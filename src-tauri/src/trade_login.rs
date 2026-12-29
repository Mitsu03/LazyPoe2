//! What the trade site's answers say of the saved login, and when to stop sending it or try it again.
//! No request, no file and no secret here: trade_session.rs keeps the one `Login` of the app.
//!
//! The site never says that a login ended: it answers as if there were none (200). Two signs show it,
//! in the answers to searches the user makes anyway: the search's limits are no longer those of an
//! account, and the offers come without travel tickets. In the logs of 27 and 28 December 2026 both
//! always went together (125 searches with the account's limits, 22 without).
//!
//! - One answer never stops the login: `enough` asks for several, of both kinds, and for more once the
//!   site has known the login.
//! - Stopped, it goes again with a later search of the user, at most `pauses` times, further and further
//!   apart; one answer then decides. The user can ask for it sooner. Nothing is sent for that alone.
//! - A 401 or 403 only counts when it is the API's own answer: an outage or Cloudflare says nothing.

use std::time::{Duration, Instant};

use serde::Serialize;

#[derive(Clone, Copy, Debug, PartialEq, Serialize)]
#[serde(rename_all = "lowercase")]
pub enum LoginState {
    /// Nothing sure yet.
    Unknown,
    /// The site knows the account.
    Recognised,
    /// The site answers as if there were no login: searches go without it, until the next try.
    Ignored,
    /// 401 or 403, several times: the same, with a single try later.
    Refused,
}

/// What one answer to a request sent with the login shows.
#[derive(Clone, Copy, Debug, PartialEq)]
pub enum Sign {
    /// The search's limits include the account's.
    AccountLimits,
    /// An offer has a travel ticket.
    Tickets,
    /// The search's limits are those of a visitor.
    NoAccountLimits,
    /// Several offers that should have a ticket have none.
    NoTickets,
    /// 401 or 403, in the API's own words.
    Denied(u16),
}

const fn minutes(n: u64) -> Duration {
    Duration::from_secs(n * 60)
}

/// How long signs against a login the site has known must last before it is stopped.
const LASTING: Duration = minutes(5);

/// The waits before each new try of a stopped login. None left: only the user, or a restart.
fn pauses(state: LoginState) -> &'static [Duration] {
    const IGNORED: [Duration; 4] = [minutes(15), minutes(30), minutes(60), minutes(120)];
    const REFUSED: [Duration; 1] = [minutes(60)];
    match state {
        LoginState::Ignored => &IGNORED,
        LoginState::Refused => &REFUSED,
        LoginState::Unknown | LoginState::Recognised => &[],
    }
}

/// The signs against the login since the last one for it.
#[derive(Clone, Copy)]
struct Against {
    limits: u32,
    tickets: u32,
    denied: u32,
    since: Option<Instant>,
}

const NOTHING: Against = Against { limits: 0, tickets: 0, denied: 0, since: None };

pub struct Login {
    state: LoginState,
    against: Against,
    /// Tries made since it was stopped.
    tries: usize,
    /// When it may go again with a search.
    next: Option<Instant>,
}

impl Login {
    pub const fn new() -> Self {
        Self { state: LoginState::Unknown, against: NOTHING, tries: 0, next: None }
    }

    pub fn state(&self) -> LoginState {
        self.state
    }

    pub fn stopped(&self) -> bool {
        matches!(self.state, LoginState::Ignored | LoginState::Refused)
    }

    /// Still sent, but the last answers didn't show the account.
    pub fn doubt(&self) -> bool {
        !self.stopped() && self.against.since.is_some()
    }

    /// A stopped login may go with the user's next search.
    pub fn may_try(&self, now: Instant) -> bool {
        self.stopped() && self.next.is_some_and(|at| at <= now)
    }

    /// The user wants it tried with the next search. Whether it was stopped.
    pub fn ask_again(&mut self, now: Instant) -> bool {
        if self.stopped() {
            self.next = Some(now);
        }
        self.stopped()
    }

    /// A search leaves with the login. For a stopped one that is its try, used up whatever comes back.
    pub fn leaves(&mut self, now: Instant) -> Option<String> {
        if !self.may_try(now) {
            return None;
        }
        self.tries += 1;
        self.plan(now);
        Some(format!("Trade login: tried again with this search (try {}). If it fails, {}.", self.tries, self.planned(now)))
    }

    fn plan(&mut self, now: Instant) {
        self.next = pauses(self.state).get(self.tries).map(|&pause| now + pause);
    }

    fn planned(&self, now: Instant) -> String {
        match self.next {
            Some(at) => format!("next try in {} min at the earliest", at.saturating_duration_since(now).as_secs().div_ceil(60)),
            None => "no other try before a restart or the user's request".into(),
        }
    }

    fn enough(&self, now: Instant) -> Option<LoginState> {
        let Against { limits, tickets, denied, since } = self.against;
        let known = self.state == LoginState::Recognised;
        let (few_limits, few_tickets, few_denied) = if known { (4, 2, 3) } else { (2, 1, 2) };
        let lasted = !known || since.is_some_and(|at| now.duration_since(at) >= LASTING);
        if denied >= few_denied {
            Some(LoginState::Refused)
        } else if limits >= few_limits && tickets >= few_tickets && lasted {
            Some(LoginState::Ignored)
        } else {
            None
        }
    }

    /// Takes a sign into account. The line for the log, when it says something new: the reason, in numbers.
    pub fn hears(&mut self, sign: Sign, now: Instant) -> Option<String> {
        let why = match sign {
            Sign::AccountLimits => return self.known("the search has the account's limits"),
            Sign::Tickets => return self.known("the offers have travel tickets"),
            Sign::NoAccountLimits => "a search without the account's limits".to_string(),
            Sign::NoTickets => "offers without travel tickets".to_string(),
            Sign::Denied(status) => format!("answer {status} from the API"),
        };
        if self.stopped() {
            // The try failed, or an answer that was still on its way.
            return Some(format!("Trade login: still NOT recognised, {why}."));
        }
        match sign {
            Sign::NoAccountLimits => self.against.limits += 1,
            Sign::NoTickets => self.against.tickets += 1,
            _ => self.against.denied += 1,
        }
        let since = *self.against.since.get_or_insert(now);
        let Against { limits, tickets, denied, .. } = self.against;
        let seen = format!(
            "{why} (in {} s: {limits} searches without the account's limits, {tickets} lists without tickets, {denied} refusals; {})",
            now.duration_since(since).as_secs(),
            if self.state == LoginState::Recognised { "recognised before" } else { "not recognised yet since it was saved or LazyPoe2 started" },
        );
        let Some(end) = self.enough(now) else { return Some(format!("Trade login: in doubt, still sent: {seen}.")) };
        *self = Self { state: end, ..Self::new() };
        self.plan(now);
        let end = if end == LoginState::Refused { "REFUSED" } else { "account recognised NO" };
        Some(format!("Trade login: {end}: {seen}. Kept on this PC, searches go without it; {}.", self.planned(now)))
    }

    fn known(&mut self, how: &str) -> Option<String> {
        let (before, doubted) = (self.state, self.doubt());
        *self = Self { state: LoginState::Recognised, ..Self::new() };
        match before {
            LoginState::Recognised if !doubted => None,
            LoginState::Recognised => Some(format!("Trade login: account recognised again, {how}: the doubt is over.")),
            LoginState::Ignored | LoginState::Refused => Some(format!("Trade login: account recognised YES, {how}: the same login works again.")),
            LoginState::Unknown => Some(format!("Trade login: account recognised YES, {how}.")),
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use LoginState::*;
    use Sign::*;

    /// Signs heard one after the other, ten seconds apart.
    fn hears(login: &mut Login, start: Instant, signs: &[Sign]) -> LoginState {
        for (i, &sign) in signs.iter().enumerate() {
            login.hears(sign, start + Duration::from_secs(10 * i as u64));
        }
        login.state()
    }

    #[test]
    fn one_answer_never_stops_a_login() {
        let now = Instant::now();
        for sign in [NoAccountLimits, NoTickets, Denied(401), Denied(403)] {
            for known in [false, true] {
                let mut login = Login::new();
                if known {
                    login.hears(Tickets, now);
                }
                assert!(login.hears(sign, now).unwrap().contains("in doubt, still sent"));
                assert!(!login.stopped() && login.doubt(), "{sign:?}");
                // The next good answer ends the doubt.
                login.hears(AccountLimits, now);
                assert!(login.state() == Recognised && !login.doubt());
            }
        }
        // One whole search, its offers included, neither: what 0.3.53 stopped at.
        assert_eq!(hears(&mut Login::new(), now, &[NoAccountLimits, NoTickets]), Unknown);
    }

    #[test]
    fn signs_of_one_kind_are_never_enough() {
        let now = Instant::now();
        for sign in [NoAccountLimits, NoTickets] {
            assert_eq!(hears(&mut Login::new(), now, &[sign; 200]), Unknown);
        }
    }

    #[test]
    fn a_login_the_site_has_known_needs_more_signs_and_more_time() {
        let now = Instant::now();
        let twice = [NoAccountLimits, NoTickets, NoAccountLimits, NoTickets];
        assert_eq!(hears(&mut Login::new(), now, &twice), Ignored);
        let mut login = Login::new();
        login.hears(Tickets, now);
        assert_eq!(hears(&mut login, now, &twice), Recognised);
        // As many as it takes, but within a minute: a passing fault of the site.
        assert_eq!(hears(&mut login, now, &twice), Recognised);
        assert!(login.doubt());
        // They last.
        let line = login.hears(NoAccountLimits, now + LASTING).unwrap();
        assert_eq!(login.state(), Ignored);
        assert!(line.contains("account recognised NO: a search without the account's limits (in 300 s: 5 searches"), "{line}");
        assert!(line.contains("recognised before") && line.contains("next try in 15 min"), "{line}");
        // The count starts again at each good answer.
        let mut login = Login::new();
        for i in 0..20 {
            assert_eq!(hears(&mut login, now + minutes(10 * i), &[Tickets, NoAccountLimits, NoTickets, NoAccountLimits]), Recognised);
        }
    }

    #[test]
    fn a_stopped_login_goes_again_later_and_only_so_often() {
        let mut now = Instant::now();
        let mut login = Login::new();
        assert_eq!([NoAccountLimits, NoAccountLimits, NoTickets].map(|sign| login.hears(sign, now).is_some()), [true; 3]);
        let start = now;
        let mut tried = Vec::new();
        // A search every minute for two days.
        for _ in 0..2880 {
            if login.may_try(now) {
                assert!(login.leaves(now).is_some());
                // Used up at once: a second search at the same time isn't one.
                assert!(!login.may_try(now) && login.leaves(now).is_none());
                tried.push((now - start).as_secs() / 60);
                assert!(login.hears(NoAccountLimits, now).unwrap().contains("still NOT recognised"));
                assert_eq!(login.state(), Ignored);
            }
            now += minutes(1);
        }
        assert_eq!(tried, [15, 45, 105, 225]);
        // The user can still ask: one more, now.
        assert!(login.ask_again(now) && login.may_try(now));
        login.leaves(now);
        assert!(!login.may_try(now + minutes(10_000)));
        // It works again: one answer is enough, and all is forgotten.
        assert!(login.hears(AccountLimits, now).unwrap().contains("the same login works again"));
        assert!(login.state() == Recognised && !login.doubt());
        assert!(!login.ask_again(now) && !login.may_try(now));
    }

    #[test]
    fn a_refused_login_gets_a_single_try() {
        let mut now = Instant::now();
        let mut login = Login::new();
        assert_eq!(hears(&mut login, now, &[Denied(401), Denied(403)]), Refused);
        let mut tries = 0;
        for _ in 0..2880 {
            if login.may_try(now) {
                login.leaves(now);
                login.hears(Denied(401), now);
                tries += 1;
            }
            now += minutes(1);
        }
        assert_eq!((tries, login.state()), (1, Refused));
        // Known before: a third one is needed.
        let mut login = Login::new();
        assert_eq!(hears(&mut login, now, &[Tickets, Denied(401), Denied(401)]), Recognised);
        assert_eq!(hears(&mut login, now + minutes(1), &[Denied(401)]), Refused);
    }
}
