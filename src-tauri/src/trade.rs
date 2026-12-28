//! Price check results from the official trade site (search, then fetch the cheapest listings), at
//! the addresses its own pages use: they aren't in GGG's list of documented APIs.
//! Called from here and not from the webview, which the trade site doesn't
//! allow (no CORS). Only on the user's request (opening the price check, or its Search button),
//! two requests a check, within the limits the trade site sends back in its headers. The same search
//! asked again within two minutes isn't sent again (trade_cache.rs).
//!
//! While a login is saved, searches and listings go with it, travel turned on or not. The trade site's
//! limits are kept apart with and without it, but a wait it imposed always holds for both.
//!
//! Travel to a seller's hideout (opt-in, trade_session.rs): once turned on, with the user's login,
//! listings come with a ticket, and one click sends one ticket, as the trade site's button does.
//! Nothing else sends it: no timer, no retry, no queue, no second one while the first is answered.

use std::collections::VecDeque;
use std::sync::Mutex;
use std::sync::atomic::{AtomicBool, Ordering};
use std::time::{Duration, Instant};

use serde_json::{Value, json};
use tauri::AppHandle;
use tauri_plugin_http::reqwest;
use tauri_plugin_http::reqwest::header::{COOKIE, HeaderMap, HeaderValue, SET_COOKIE};

use crate::trade_cache::{self, Key};
use crate::trade_login::{LoginState, Sign};
use crate::trade_session;

const API: &str = "https://www.pathofexile.com/api/trade2";
/// Listings fetched in one request (the API's maximum).
const FETCH_MAX: usize = 10;

/// One limit: at most `max` requests in `period`.
#[derive(Clone, Copy, Debug, PartialEq)]
struct Rule {
    max: usize,
    period: Duration,
    /// Counted by account: only the requests sent with the login. Any other (by address) counts them all.
    account: bool,
    /// What the site had counted, and when it said so.
    counted: Option<(Instant, u64)>,
}

impl Rule {
    /// Seconds before one more request fits, from when the earlier ones left.
    ///
    /// The site's own count decides when it is higher than ours: it sees the user's other tools, and
    /// on 27 December 2026 it had counted two after one search (why isn't known). It is spread over our requests it
    /// had counted, which leave the period one after the other.
    fn wait(&self, sent: &VecDeque<(Instant, bool)>, now: Instant) -> Option<u64> {
        let mine = || sent.iter().filter(|&&(_, login)| login || !self.account).map(|&(t, _)| t);
        let share = self.counted.map_or(1.0, |(at, count)| {
            let ours = mine().filter(|&t| t <= at && at.duration_since(t) < self.period).count().max(1);
            (count as f64 / ours as f64).max(1.0)
        });
        let weight = |t: Instant| if self.counted.is_some_and(|(at, _)| t <= at) { share } else { 1.0 };
        let recent: Vec<_> = mine().filter(|&t| now.duration_since(t) < self.period).collect();
        let mut total: f64 = recent.iter().map(|&t| weight(t)).sum();
        // One request of margin: other tools of the user (the trade site itself) count too.
        let most = (self.max.max(2) - 1) as f64;
        let mut wait = None;
        for t in recent {
            if total < most - 1e-6 {
                break;
            }
            total -= weight(t);
            wait = Some((self.period - now.duration_since(t)).as_secs() + 1);
        }
        wait
    }
}

/// What a response says of one of its limits: "X-Rate-Limit-Rules: Account,Ip", then for each
/// "X-Rate-Limit-Ip: 5:10:60,15:60:300" (max:period:penalty) and "X-Rate-Limit-Ip-State: 1:10:0,1:60:0"
/// (sent:period:seconds still blocked).
struct Policy {
    name: String,
    limits: String,
    state: String,
}

fn policies(headers: &HeaderMap) -> Vec<Policy> {
    // A header may come once with everything, or several times.
    let text = |name: &str| headers.get_all(name).iter().filter_map(|v| v.to_str().ok()).collect::<Vec<_>>().join(",");
    text("x-rate-limit-rules")
        .split(',')
        .map(|name| name.trim().to_ascii_lowercase())
        .filter(|name| !name.is_empty() && name.chars().all(|c| c.is_ascii_alphanumeric() || c == '-'))
        .map(|name| Policy { limits: text(&format!("x-rate-limit-{name}")), state: text(&format!("x-rate-limit-{name}-state")), name })
        .collect()
}

/// "5:10:60, 15:60:300": three numbers each. What isn't is left out.
fn triples(text: &str) -> Vec<[u64; 3]> {
    text.split(',')
        .filter_map(|triple| {
            let numbers: Vec<u64> = triple.split(':').map(|n| n.trim().parse()).collect::<Result<_, _>>().ok()?;
            numbers.try_into().ok()
        })
        .collect()
}

fn retry_after(headers: &HeaderMap) -> Option<u64> {
    headers.get("retry-after")?.to_str().ok()?.trim().parse().ok()
}

/// One line for the log: the mode, the limits and where they stand. Only names, digits and separators
/// of these headers: nothing of the login, the account or the search.
fn measure(account: bool, known: LoginState, status: u16, moved: bool, headers: &HeaderMap, given: Option<&str>, took: Duration) -> String {
    let numbers = |text: &str| {
        let kept: String = text.chars().filter(|c| c.is_ascii_digit() || matches!(c, ':' | ',')).take(120).collect();
        if kept.is_empty() { "none".to_string() } else { kept }
    };
    let rules: Vec<_> = policies(headers)
        .iter()
        .take(4)
        .map(|p| format!("{} limits {} state {}", p.name.chars().take(20).collect::<String>(), numbers(&p.limits), numbers(&p.state)))
        .collect();
    format!(
        "Trade search {} login{}: answer {status}{}; {}; retry-after {}{}; {} ms",
        with_or_without(account),
        // As known before this search: its own listings tell, just after.
        match (account, known) {
            (false, _) => "",
            (true, LoginState::Recognised) => " (account recognised: yes)",
            (true, LoginState::Unknown) => " (account recognised: unknown yet)",
            (true, LoginState::Ignored | LoginState::Refused) => " (account recognised: no)",
        },
        // Sent on to another address by the site: that would count twice.
        if moved { " (redirected)" } else { "" },
        if rules.is_empty() { "no limits given".into() } else { rules.join("; ") },
        retry_after(headers).map_or("none".into(), |secs| secs.to_string()),
        given.map(|what| format!("; the site gives {what}")).unwrap_or_default(),
        took.as_millis(),
    )
}

/// Whether the answer to a request sent with the login hands out a session, in fixed words: only for
/// the log, to know if the site ever renews one. Its value is neither kept nor written.
fn session_given(headers: &HeaderMap, sent: &HeaderValue) -> Option<&'static str> {
    let given = headers.get_all(SET_COOKIE).iter().filter_map(|v| v.to_str().ok()?.split(';').next().map(str::trim)).find(|c| c.starts_with("POESESSID"))?;
    Some(if sent.to_str().is_ok_and(|sent| sent == given) { "the same session" } else { "another session" })
}

/// Whether the site counted a search for an account, from the limits it gives. None: it gave none.
fn account_limits(headers: &HeaderMap) -> Option<bool> {
    let given: Vec<_> = policies(headers).into_iter().filter(|p| !triples(&p.limits).is_empty()).collect();
    if given.is_empty() { None } else { Some(given.iter().any(|p| p.name == "account")) }
}

fn with_or_without(account: bool) -> &'static str {
    if account { "WITH" } else { "WITHOUT" }
}

/// The same for the listings of a search, shorter: how long the site took.
fn measure_listings(account: bool, status: u16, took: Duration) -> String {
    format!("Trade offers {} login: answer {status}; {} ms", with_or_without(account), took.as_millis())
}

/// A wait longer than this is a mistake (and would overflow the clock).
const LONGEST_WAIT: u64 = 30 * 24 * 3600;

/// The limits of one kind of request (search or fetch), as the trade site last gave them.
struct Limiter {
    /// Without the login, and with it.
    rules: [Vec<Rule>; 2],
    /// When each request left, and whether it had the login.
    sent: VecDeque<(Instant, bool)>,
    /// The wait the site imposed. It holds with and without the login: signing in or out must not lift it.
    blocked_until: Option<Instant>,
}

impl Limiter {
    fn new(rules: &[(usize, u64)]) -> Self {
        let rules: Vec<_> = rules.iter().map(|&(max, secs)| Rule { max, period: Duration::from_secs(secs), account: false, counted: None }).collect();
        Self { rules: [rules.clone(), rules], sent: VecDeque::new(), blocked_until: None }
    }

    /// The searches, before the site's first answer: what it allows without an account (the higher limits
    /// of a recognised one are only used once the site has given them), and by account at most 3 in 5 s.
    fn for_searches() -> Self {
        let mut limiter = Self::new(&[(5, 10), (15, 60), (30, 300)]);
        limiter.rules[1].push(Rule { max: 3, period: Duration::from_secs(5), account: true, counted: None });
        limiter
    }

    /// Seconds to wait before the next request, or None when it can go now.
    fn wait(&mut self, account: bool, now: Instant) -> Option<u64> {
        if let Some(until) = self.blocked_until {
            if until > now {
                return Some((until - now).as_secs() + 1);
            }
            self.blocked_until = None;
        }
        let longest = self.rules.iter().flatten().map(|r| r.period).max().unwrap_or_default();
        while self.sent.front().is_some_and(|&(t, _)| now.duration_since(t) > longest) {
            self.sent.pop_front();
        }
        self.rules[usize::from(account)].iter().filter_map(|rule| rule.wait(&self.sent, now)).max()
    }

    /// Counts a request that leaves now, or says how long to wait.
    fn leave(&mut self, account: bool, now: Instant) -> Result<(), u64> {
        self.wait(account, now).map_or_else(
            || {
                self.sent.push_back((now, account));
                Ok(())
            },
            Err,
        )
    }

    /// Nothing leaves before that; a longer wait already imposed stays.
    fn block(&mut self, secs: u64, now: Instant) {
        self.blocked_until = self.blocked_until.max(Some(now + Duration::from_secs(secs.min(LONGEST_WAIT))));
    }

    /// Reads the limits from a response to a request sent with or without the login.
    fn learn(&mut self, account: bool, headers: &HeaderMap, now: Instant) {
        let mut rules = Vec::new();
        for policy in policies(headers) {
            let by_account = policy.name == "account";
            let states = triples(&policy.state);
            rules.extend(triples(&policy.limits).iter().map(|&[max, secs, _]| Rule {
                max: max as usize,
                period: Duration::from_secs(secs),
                account: by_account,
                counted: states.iter().find(|state| state[1] == secs).map(|state| (now, state[0])),
            }));
            // Already restricted (state's third number): wait as long as the site says.
            for [_, _, restricted] in states {
                if restricted > 0 {
                    self.block(restricted, now);
                }
            }
        }
        if !rules.is_empty() {
            self.rules[usize::from(account)] = rules;
        }
        if let Some(secs) = retry_after(headers).filter(|&secs| secs > 0) {
            self.block(secs, now);
        }
    }
}

struct Limits {
    search: Limiter,
    fetch: Limiter,
    exchange: Limiter,
    travel: Limiter,
}

/// The kinds of request, each with its own limits on the trade site.
#[derive(Clone, Copy)]
enum Kind {
    Search,
    Fetch,
    Exchange,
    Travel,
}

static LIMITS: Mutex<Option<Limits>> = Mutex::new(None);

fn with_limiter<T>(kind: Kind, f: impl FnOnce(&mut Limiter) -> T) -> T {
    let mut limits = LIMITS.lock().unwrap_or_else(|e| e.into_inner());
    // Until the site tells its own: about what it allows today, on the safe side.
    let limits = limits.get_or_insert_with(|| Limits {
        search: Limiter::for_searches(),
        fetch: Limiter::new(&[(12, 4), (16, 12)]),
        exchange: Limiter::new(&[(5, 15), (10, 90), (30, 300)]),
        travel: Limiter::new(&[(10, 10)]),
    });
    f(match kind {
        Kind::Search => &mut limits.search,
        Kind::Fetch => &mut limits.fetch,
        Kind::Exchange => &mut limits.exchange,
        Kind::Travel => &mut limits.travel,
    })
}

/// How LazyPoe2 identifies itself to pathofexile.com (the data scripts: scripts/user-agent.mjs).
///
/// GGG's rule (https://www.pathofexile.com/developer/docs, "User Agent") asks for
/// `OAuth {$clientId}/{$version} (contact: {$contact}) ...`. The `OAuth {$clientId}` part can't be met:
/// LazyPoe2 has no client id, as GGG doesn't take new applications at the moment, and a made-up one
/// would be false. If GGG registers the app, the format must become `OAuth {clientId}/…`.
const USER_AGENT: &str = concat!("LazyPoe2/", env!("CARGO_PKG_VERSION"), " (contact: https://github.com/andyanthoine/LazyPoe2)");

fn builder() -> reqwest::ClientBuilder {
    reqwest::Client::builder()
        .user_agent(USER_AGENT)
        .timeout(Duration::from_secs(15))
}

fn client() -> Result<reqwest::Client, String> {
    builder().build().map_err(|e| e.to_string())
}

/// For the requests that carry the login: HTTPS only, never followed to another address, sent once.
fn login_client() -> Result<reqwest::Client, String> {
    builder()
        .https_only(true)
        .redirect(reqwest::redirect::Policy::none())
        .retry(reqwest::retry::never())
        .build()
        .map_err(|e| e.to_string())
}

/// Adds the login to a request to www.pathofexile.com, and refuses any other address.
fn with_login(request: reqwest::RequestBuilder, login: &str) -> Result<reqwest::RequestBuilder, String> {
    let to_the_site = request
        .try_clone()
        .and_then(|r| r.build().ok())
        .is_some_and(|r| r.url().scheme() == "https" && r.url().host_str() == Some("www.pathofexile.com") && r.url().port().is_none());
    if !to_the_site {
        return Err("the login is only for www.pathofexile.com".into());
    }
    let mut cookie = HeaderValue::from_str(&format!("POESESSID={login}")).map_err(|_| "the saved login can't be used".to_string())?;
    // Left out of what the HTTP library prints.
    cookie.set_sensitive(true);
    Ok(request.header(COOKIE, cookie))
}

/// A search, its listings or offers. With the login when there is one to send (`trade_session::usable`):
/// the listings then carry their travel ticket. Sent once, whatever the answer.
async fn send(app: &AppHandle, login: Option<&str>, kind: Kind, request: impl FnOnce(reqwest::Client) -> reqwest::RequestBuilder) -> Result<Value, String> {
    let Answer { status, body, account_limits } = ask(kind, login.is_some(), prepare(login, request)?).await?;
    let Some(login) = login else { return read(status, &body) };
    if is_refusal(status, &body) {
        learned(app, login, Sign::Denied(status.as_u16()));
        return Err(refused().into());
    }
    if let Some(known) = account_limits.filter(|_| matches!(kind, Kind::Search) && status.is_success()) {
        learned(app, login, if known { Sign::AccountLimits } else { Sign::NoAccountLimits });
    }
    read(status, &body)
}

/// What the user reads of a refusal.
fn refused() -> &'static str {
    trade_session::stopped().unwrap_or(trade_session::DENIED)
}

/// Every window hears of a change, for its notice and Options.
fn learned(app: &AppHandle, login: &str, sign: Sign) {
    if trade_session::learned(login, sign) {
        trade_session::tell(app);
    }
}

/// Whether the site knew the account, from listings asked for with the login (nothing more is sent to
/// find out). It answers an expired login as if there were none: 200, without any ticket.
///
/// - One ticket is enough for yes: without an account there is none.
/// - A sign of no (trade_login.rs asks for several) takes several Instant Buyout offers (`instant`: the search asked for these only), of several
///   sellers, and not one ticket. In-person offers, or a few of one seller (the user's own can't be
///   travelled to), say nothing.
fn recognised(listings: &Value, instant: bool) -> Option<Sign> {
    let listings: Vec<&Value> = listings.as_array().into_iter().flatten().map(|entry| &entry["listing"]).filter(|l| l.is_object()).collect();
    let ticket = |l: &&Value| ["hideout_token", "whisper_token"].iter().any(|name| l[name].as_str().is_some_and(|t| !t.is_empty()));
    if listings.iter().any(ticket) {
        return Some(Sign::Tickets);
    }
    let mut sellers: Vec<_> = listings.iter().filter_map(|l| l["account"]["name"].as_str()).collect();
    let enough = sellers.len() >= 3;
    sellers.sort_unstable();
    sellers.dedup();
    (instant && enough && sellers.len() >= 2).then_some(Sign::NoTickets)
}

fn prepare(login: Option<&str>, request: impl FnOnce(reqwest::Client) -> reqwest::RequestBuilder) -> Result<reqwest::RequestBuilder, String> {
    match login {
        Some(login) => with_login(request(login_client()?), login),
        None => Ok(request(client()?)),
    }
}

/// 401 or 403, from the API itself: its errors are JSON. A page of Cloudflare's, or of a site that is
/// down, says nothing of the login.
fn is_refusal(status: reqwest::StatusCode, body: &[u8]) -> bool {
    matches!(status.as_u16(), 401 | 403) && serde_json::from_slice::<Value>(body).is_ok_and(|answer| answer["error"].is_object())
}

struct Answer {
    status: reqwest::StatusCode,
    body: Vec<u8>,
    /// `account_limits` of its headers.
    account_limits: Option<bool>,
}

fn read(status: reqwest::StatusCode, body: &[u8]) -> Result<Value, String> {
    let json: Value = serde_json::from_slice(body).map_err(|_| format!("the trade site answered {status}"))?;
    if !status.is_success() {
        let message = json["error"]["message"].as_str().unwrap_or("error");
        return Err(format!("the trade site answered {status}: {message}"));
    }
    Ok(json)
}

/// `account`: the request carries the login.
async fn ask(kind: Kind, account: bool, request: reqwest::RequestBuilder) -> Result<Answer, String> {
    with_limiter(kind, |l| l.leave(account, Instant::now())).map_err(|secs| format!("wait:{secs}"))?;
    if account && matches!(kind, Kind::Search) {
        trade_session::leaves();
    }
    let asked = request.try_clone().and_then(|r| r.build().ok());
    let started = Instant::now();
    let response = request.send().await.map_err(|e| e.to_string())?;
    let now = Instant::now();
    let status = response.status();
    let moved = asked.as_ref().is_some_and(|r| r.url() != response.url());
    let headers = response.headers().clone();
    let wait = with_limiter(kind, |l| {
        l.learn(account, &headers, now);
        // Too many requests, and no time given.
        if status.as_u16() == 429 && l.blocked_until.is_none_or(|until| until <= now) {
            l.block(60, now);
        }
        l.blocked_until.map(|until| until.saturating_duration_since(now).as_secs())
    });
    let body = response.bytes().await;
    // From the sending to the whole answer. At most one line per request really sent, which the limits
    // themselves keep few.
    let took = started.elapsed();
    match kind {
        Kind::Search => {
            let given = asked.as_ref().and_then(|r| session_given(&headers, r.headers().get(COOKIE)?));
            crate::log::line(measure(account, trade_session::state(), status.as_u16(), moved, &headers, given, took));
        }
        Kind::Fetch => crate::log::line(measure_listings(account, status.as_u16(), took)),
        Kind::Exchange | Kind::Travel => {}
    }
    if status.as_u16() == 429 {
        return Err(format!("wait:{}", wait.unwrap_or(60)));
    }
    Ok(Answer { status, body: body.map_err(|e| e.to_string())?.to_vec(), account_limits: account_limits(&headers) })
}

fn search_request(client: reqwest::Client, league: &str, query: &str) -> reqwest::RequestBuilder {
    client.post(format!("{API}/search/poe2/{}", urlencode(league))).header("Content-Type", "application/json").body(query.to_string())
}

/// Searches the trade site: { id, total, result: [listing ids, cheapest first] }, and "age" in seconds
/// when the answer to the same search was reused (`fresh`: never, the user asked to refresh).
#[tauri::command]
pub async fn trade_search(app: AppHandle, league: String, query: Value, fresh: bool) -> Result<Value, String> {
    // A new try of a stopped login: an answer kept without it still does, nothing is sent for the try alone.
    let trying = trade_session::trying();
    let login = trade_session::usable_for_search(&app);
    let query = query.to_string();
    let mut key = Key::Search { account: login.is_some() && !trying, league, query };
    if !fresh && let Some((mut answer, age)) = trade_cache::get(&key) {
        crate::debug::line(format!("[trade] same search as {} s ago: nothing sent", age.as_secs()));
        answer["age"] = age.as_secs().into();
        return Ok(answer);
    }
    let Key::Search { league, query, .. } = &key else { unreachable!() };
    crate::debug::line(format!("[trade] search in {league}"));
    let result = send(&app, login.as_deref(), Kind::Search, |client| search_request(client, league, query)).await?;
    crate::debug::line(format!("[trade] {} results", result["total"]));
    // Kept as the next search will ask for it: without the login, if it was just stopped or its try failed.
    if let Key::Search { account, .. } = &mut key {
        *account = login.is_some() && trade_session::stopped().is_none();
    }
    trade_cache::put(key, &result);
    Ok(result)
}

/// The sellers of a currency-like item on the trade site's exchange (cheapest first, up to 100,
/// with their offers): { total, result: { id: listing } }.
#[tauri::command]
pub async fn trade_exchange(app: AppHandle, league: String, query: Value) -> Result<Value, String> {
    let url = format!("{API}/exchange/poe2/{}", urlencode(&league));
    crate::debug::line(format!("[trade] exchange in {league}"));
    let request = |client: reqwest::Client| client.post(&url).header("Content-Type", "application/json").body(query.to_string());
    let result = send(&app, trade_session::usable(&app).as_deref(), Kind::Exchange, request).await?;
    crate::debug::line(format!("[trade] {} exchange offers", result["total"]));
    Ok(result)
}

/// The listings (price, seller, item) of up to 10 ids of a search. `instant`: it only asked for Instant
/// Buyout offers.
#[tauri::command]
pub async fn trade_fetch(app: AppHandle, search_id: String, ids: Vec<String>, instant: bool) -> Result<Value, String> {
    if ids.is_empty() || ids.len() > FETCH_MAX || !ids.iter().chain([&search_id]).all(|s| s.chars().all(|c| c.is_ascii_alphanumeric() || c == '-' || c == '_')) {
        return Err("bad listing ids".into());
    }
    let url = format!("{API}/fetch/{}?query={search_id}", ids.join(","));
    let login = trade_session::usable(&app);
    // With the login, they carry travel tickets, which expire: always asked for again.
    let key = login.is_none().then_some(Key::Listings { search: search_id, ids });
    if let Some((listings, _)) = key.as_ref().and_then(trade_cache::get) {
        return Ok(listings);
    }
    let listings = send(&app, login.as_deref(), Kind::Fetch, |client| client.get(&url)).await?["result"].take();
    if let Some(login) = &login
        && let Some(sign) = recognised(&listings, instant)
    {
        learned(&app, login, sign);
    }
    if let Some(key) = key {
        trade_cache::put(key, &listings);
    }
    Ok(listings)
}

/// A travel request is waiting for its answer.
static TRAVELLING: AtomicBool = AtomicBool::new(false);

/// The one travel request allowed at a time, until dropped.
struct OneTravel<'a>(&'a AtomicBool);

impl<'a> OneTravel<'a> {
    fn begin(flag: &'a AtomicBool) -> Result<Self, String> {
        if flag.swap(true, Ordering::SeqCst) { Err(IN_PROGRESS.into()) } else { Ok(Self(flag)) }
    }
}

impl Drop for OneTravel<'_> {
    fn drop(&mut self) {
        self.0.store(false, Ordering::SeqCst);
    }
}

const IN_PROGRESS: &str = "A travel is already waiting for its answer: this click sent nothing.";
const NO_LOGIN: &str = "Travel to hideout is off, or no login is saved: see Options → Price check.";
const NO_TICKET: &str = "This offer has no travel ticket: open it on the trade site.";
const NO_ANSWER: &str = "No answer from the trade site. The travel may still have started: look at the game before you click again.";
const NOT_ACCEPTED: &str = "The trade site didn't accept this travel: the item may be sold. Nothing was sent again.";

/// The login a travel goes with: none while travel is off, though the searches may have one.
fn travel_login(on: bool, login: impl FnOnce() -> Option<String>) -> Option<String> {
    if on { login() } else { None }
}

/// The request the trade site's own button sends, with the listing's ticket.
fn travel_request(client: &reqwest::Client, login: &str, ticket: &str) -> Result<reqwest::RequestBuilder, String> {
    let request = client
        .post(format!("{API}/whisper"))
        .header("Content-Type", "application/json")
        .header("X-Requested-With", "XMLHttpRequest")
        .header("Origin", "https://www.pathofexile.com")
        .header("Referer", "https://www.pathofexile.com/trade2")
        .body(json!({ "token": ticket }).to_string());
    with_login(request, login)
}

/// What the site's answer means, in fixed texts: its own isn't shown.
fn travel_answer(status: reqwest::StatusCode, body: &[u8]) -> Result<(), String> {
    if is_refusal(status, body) {
        return Err(refused().into());
    }
    let accepted = status.is_success() && serde_json::from_slice::<Value>(body).is_ok_and(|answer| answer["success"].as_bool() != Some(false) && answer["error"].is_null());
    if accepted { Ok(()) } else { Err(NOT_ACCEPTED.into()) }
}

/// Travel to the seller's hideout: one click of the user, one request.
#[tauri::command]
pub async fn trade_travel(app: AppHandle, token: String) -> Result<(), String> {
    let _one = OneTravel::begin(&TRAVELLING)?;
    if let Some(why) = trade_session::stopped() {
        return Err(why.into());
    }
    // Turned off, nothing is asked for, whatever a window sends.
    let login = travel_login(trade_session::on(&app), || trade_session::usable(&app)).ok_or(NO_LOGIN)?;
    if token.is_empty() {
        return Err(NO_TICKET.into());
    }
    match ask(Kind::Travel, true, travel_request(&login_client()?, &login, &token)?).await {
        Ok(Answer { status, body, .. }) => {
            crate::debug::line(format!("[trade] travel to hideout: the site answered {}", status.as_u16()));
            if is_refusal(status, &body) {
                learned(&app, &login, Sign::Denied(status.as_u16()));
            }
            travel_answer(status, &body)
        }
        Err(e) if e.starts_with("wait:") => Err(e),
        Err(_) => {
            crate::debug::line("[trade] travel to hideout: no answer");
            Err(NO_ANSWER.into())
        }
    }
}

fn urlencode(text: &str) -> String {
    let mut out = String::new();
    for b in text.bytes() {
        match b {
            b'A'..=b'Z' | b'a'..=b'z' | b'0'..=b'9' | b'-' | b'_' | b'.' | b'~' => out.push(b as char),
            _ => out.push_str(&format!("%{b:02X}")),
        }
    }
    out
}

#[cfg(test)]
mod tests {
    use super::*;
    use tauri_plugin_http::reqwest::header::HeaderName;

    const fn secs(n: u64) -> Duration {
        Duration::from_secs(n)
    }

    fn headers(list: &[(&str, &str)]) -> HeaderMap {
        list.iter().map(|(name, value)| (HeaderName::from_bytes(name.as_bytes()).unwrap(), HeaderValue::from_str(value).unwrap())).collect()
    }

    #[test]
    fn waits_before_the_limit() {
        let now = Instant::now();
        let mut limiter = Limiter::new(&[(3, 10)]);
        assert_eq!(limiter.leave(false, now), Ok(()));
        assert_eq!(limiter.leave(false, now), Ok(()));
        // 2 sent of 3: the margin keeps the third for the user's own use of the site.
        assert_eq!(limiter.leave(false, now + secs(1)), Err(10));
        assert_eq!(limiter.sent.len(), 2);
        assert_eq!(limiter.wait(false, now + secs(11)), None);
    }

    #[test]
    fn a_limit_that_shrank_gives_the_whole_wait_at_once() {
        let now = Instant::now();
        let mut limiter = Limiter::new(&[(10, 60)]);
        for i in 0..4 {
            assert_eq!(limiter.leave(false, now + secs(10 * i)), Ok(()));
        }
        limiter.learn(false, &headers(&[("X-Rate-Limit-Rules", "Ip"), ("X-Rate-Limit-Ip", "3:60:60")]), now + secs(30));
        // At most one of the four may still count: the third (sent at 20 s) has to leave the minute.
        assert_eq!(limiter.wait(false, now + secs(30)), Some(51));
        assert_eq!(limiter.wait(false, now + secs(80)), None);
    }

    /// The limits given without a login on 27 December 2026, and two counted after one search.
    #[test]
    fn follows_the_count_of_the_site_when_it_is_higher() {
        let rules = [("X-Rate-Limit-Rules", "Ip"), ("X-Rate-Limit-Ip", "5:10:60,15:60:300,30:300:1800,600:21600:3600")];
        let state = |count: u64| [10, 60, 300, 21600].map(|period| format!("{count}:{period}:0")).join(",");
        let start = Instant::now();
        let mut limiter = Limiter::new(&[(5, 10), (15, 60), (30, 300)]);
        let answered = |limiter: &mut Limiter, count: u64, now: Instant| {
            let mut given = headers(&rules);
            given.insert("x-rate-limit-ip-state", HeaderValue::from_str(&state(count)).unwrap());
            limiter.learn(false, &given, now);
        };
        assert_eq!(limiter.leave(false, start), Ok(()));
        answered(&mut limiter, 2, start);
        assert_eq!(limiter.leave(false, start + secs(1)), Ok(()));
        answered(&mut limiter, 4, start + secs(1));
        // Four of five already: a third search would be blocked for a minute. It fits once the first is 10 s old.
        assert_eq!(limiter.leave(false, start + secs(2)), Err(9));
        assert_eq!(limiter.wait(false, start + secs(10)), None);
        // A count that isn't higher than ours changes nothing.
        answered(&mut limiter, 1, start + secs(2));
        assert_eq!(limiter.leave(false, start + secs(2)), Ok(()));
    }

    /// The limits given to a recognised account on 27 December 2026.
    #[test]
    fn keeps_within_every_limit_of_a_recognised_account_at_once() {
        let given = headers(&[
            ("X-Rate-Limit-Rules", "Account,Ip"),
            ("X-Rate-Limit-Account", "3:5:60"),
            ("X-Rate-Limit-Account-State", "1:5:0"),
            ("X-Rate-Limit-Ip", "8:10:60,15:60:120,60:300:1800,600:10800:3600"),
            ("X-Rate-Limit-Ip-State", "1:10:0,1:60:0,1:300:0,1:10800:0"),
        ]);
        let start = Instant::now();
        let mut limiter = Limiter::for_searches();
        assert_eq!(limiter.leave(true, start), Ok(()));
        limiter.learn(true, &given, start);
        let rules: Vec<_> = limiter.rules[1].iter().map(|r| (r.max, r.period.as_secs(), r.account)).collect();
        assert_eq!(rules, [(3, 5, true), (8, 10, false), (15, 60, false), (60, 300, false), (600, 10800, false)]);
        // Searches as fast as it lets them go, for more than three hours.
        let (mut now, mut left) = (start, vec![start]);
        while now < start + secs(12_000) {
            match limiter.leave(true, now) {
                Ok(()) => left.push(now),
                Err(wait) => now += secs(wait),
            }
        }
        let most = |period: u64| left.iter().map(|&from| left.iter().filter(|&&t| t >= from && t < from + secs(period)).count()).max().unwrap();
        // One of margin under each limit; the account's own (3 in 5 s) also keeps under 8 in 10 s.
        assert_eq!([5, 10, 60, 300, 10800].map(most), [2, 4, 14, 59, 599]);
        // The login gone, or not recognised any more: the lower limits hold at once, with all these counted.
        assert!(limiter.leave(false, now).is_err());
    }

    #[test]
    fn starts_carefully_with_and_without_the_login() {
        let now = Instant::now();
        for (login, at_once, wait) in [(false, 4, 11), (true, 2, 6)] {
            let mut limiter = Limiter::for_searches();
            for _ in 0..at_once {
                assert_eq!(limiter.leave(login, now), Ok(()));
            }
            assert_eq!(limiter.leave(login, now), Err(wait));
            // Never more than the site gives without an account.
            assert!(limiter.rules[usize::from(login)].contains(&Rule { max: 30, period: secs(300), account: false, counted: None }));
        }
    }

    #[test]
    fn reads_several_rules_whatever_their_case_and_spaces() {
        let now = Instant::now();
        let expected = [(3, 5, true), (30, 60, true), (5, 10, false), (15, 60, false)].map(|(max, period, account)| Rule { max, period: secs(period), account, counted: None });
        for rules in ["Account,Ip", "account, ip", " ACCOUNT ,  IP "] {
            let mut limiter = Limiter::new(&[(99, 99)]);
            limiter.learn(
                true,
                &headers(&[("X-Rate-Limit-Rules", rules), ("X-Rate-Limit-Account", "3:5:60, 30:60:300"), ("x-rate-limit-ip", " 5 : 10 : 60 ,bad,15:60:300")]),
                now,
            );
            assert_eq!(limiter.rules[1], expected, "{rules}");
            // What was learned with the login says nothing of the limits without it.
            assert_eq!(limiter.rules[0], Limiter::new(&[(99, 99)]).rules[0]);
        }
        // One header per rule.
        let mut limiter = Limiter::new(&[]);
        let mut twice = headers(&[("x-rate-limit-rules", "Account"), ("x-rate-limit-account", "3:5:60,30:60:300"), ("x-rate-limit-ip", "5:10:60,15:60:300")]);
        twice.append("x-rate-limit-rules", HeaderValue::from_static("Ip"));
        limiter.learn(true, &twice, now);
        assert_eq!(limiter.rules[1], expected);
        // Nothing readable: the limits known before stay.
        limiter.learn(true, &headers(&[("x-rate-limit-rules", "Ip,, "), ("x-rate-limit-ip", "x")]), now);
        assert_eq!(limiter.rules[1], expected);
    }

    #[test]
    fn keeps_the_longest_wait_with_and_without_the_login() {
        let now = Instant::now();
        // The longest isn't the last one, nor of the last rule.
        let blocked = headers(&[
            ("X-Rate-Limit-Rules", "Account, Ip"),
            ("X-Rate-Limit-Account", "3:5:60,30:60:300"),
            ("X-Rate-Limit-Account-State", "4:5:20,31:60:300"),
            ("X-Rate-Limit-Ip", "5:10:60"),
            ("X-Rate-Limit-Ip-State", "6:10:60"),
            ("Retry-After", "45"),
        ]);
        for (sent_with, asked_with) in [(true, true), (true, false), (false, true), (false, false)] {
            let mut limiter = Limiter::new(&[(5, 10)]);
            limiter.learn(sent_with, &blocked, now);
            assert_eq!(limiter.wait(asked_with, now), Some(301));
            // A later, quieter answer in the other mode, or a shorter wait, doesn't lift it.
            limiter.learn(asked_with, &headers(&[("X-Rate-Limit-Rules", "Ip"), ("X-Rate-Limit-Ip", "5:10:60"), ("X-Rate-Limit-Ip-State", "1:10:0"), ("Retry-After", "3")]), now);
            assert_eq!(limiter.wait(asked_with, now + secs(100)), Some(201));
            assert_eq!(limiter.wait(asked_with, now + secs(300)), None);
        }
        // An absurd value doesn't overflow the clock.
        let mut limiter = Limiter::new(&[]);
        limiter.block(u64::MAX, now);
        assert_eq!(limiter.wait(false, now), Some(LONGEST_WAIT + 1));
    }

    #[test]
    fn the_address_counts_every_request_and_the_account_only_its_own() {
        let now = Instant::now();
        let mut limiter = Limiter::new(&[(100, 60)]);
        limiter.learn(false, &headers(&[("X-Rate-Limit-Rules", "Ip"), ("X-Rate-Limit-Ip", "4:60:60")]), now);
        limiter.learn(true, &headers(&[("X-Rate-Limit-Rules", "Account"), ("X-Rate-Limit-Account", "3:60:60")]), now);
        assert_eq!(limiter.leave(false, now), Ok(()));
        assert_eq!(limiter.leave(false, now), Ok(()));
        // Neither of those had the login: the account still has its two.
        assert_eq!(limiter.leave(true, now), Ok(()));
        // Signing out doesn't forget the request sent with the login: the address has sent three.
        assert_eq!(limiter.leave(false, now), Err(61));
        assert_eq!(limiter.leave(true, now), Ok(()));
        assert_eq!(limiter.leave(true, now), Err(61));
    }

    #[test]
    fn a_search_carries_the_login_only_when_there_is_one() {
        let build = |login| prepare(login, |client| search_request(client, "Fate of the Vaal", r#"{"query":{}}"#)).unwrap().build().unwrap();
        let (with, without) = (build(Some(LOGIN)), build(None));
        assert_eq!(with.headers()[COOKIE].to_str().unwrap(), format!("POESESSID={LOGIN}"));
        assert!(!without.headers().contains_key(COOKIE));
        for request in [&with, &without] {
            assert_eq!(request.url().as_str(), "https://www.pathofexile.com/api/trade2/search/poe2/Fate%20of%20the%20Vaal");
            assert_eq!(request.body().unwrap().as_bytes().unwrap(), br#"{"query":{}}"#);
            assert!(!format!("{request:?}").contains(LOGIN));
        }
        // To any other address, a request with the login isn't even made.
        let error = prepare(Some(LOGIN), |client| client.get("https://poe.ninja/")).unwrap_err();
        assert!(!error.contains(LOGIN));
    }

    #[test]
    fn the_log_line_has_the_limits_and_nothing_personal() {
        let given = [
            ("X-Rate-Limit-Policy", "trade-search-request-limit"),
            ("X-Rate-Limit-Rules", "Account,Ip"),
            ("X-Rate-Limit-Account", "3:5:60"),
            ("X-Rate-Limit-Account-State", "1:5:0"),
            ("X-Rate-Limit-Ip", "5:10:60,15:60:300"),
            ("X-Rate-Limit-Ip-State", "1:10:0,1:60:0"),
        ];
        assert_eq!(
            measure(true, LoginState::Recognised, 200, false, &headers(&given), None, Duration::from_micros(431_900)),
            "Trade search WITH login (account recognised: yes): answer 200; account limits 3:5:60 state 1:5:0; ip limits 5:10:60,15:60:300 state 1:10:0,1:60:0; retry-after none; 431 ms"
        );
        assert_eq!(measure(false, LoginState::Unknown, 429, true, &headers(&[("Retry-After", "77")]), None, secs(2)), "Trade search WITHOUT login: answer 429 (redirected); no limits given; retry-after 77; 2000 ms");
        assert_eq!(measure_listings(true, 200, Duration::from_millis(98)), "Trade offers WITH login: answer 200; 98 ms");
        assert_eq!(measure_listings(false, 429, Duration::ZERO), "Trade offers WITHOUT login: answer 429; 0 ms");
        // Whatever the site would put there: only digits and separators, and short.
        let long = "9".repeat(5000);
        let odd = measure(
            true,
            LoginState::Unknown,
            200,
            false,
            &headers(&[("X-Rate-Limit-Rules", "Ip,Name#1234"), ("X-Rate-Limit-Ip", "Seller POESESSID=zz"), ("X-Rate-Limit-Ip-State", &long), ("Set-Cookie", LOGIN), ("X-Account", "Name")]),
            None,
            secs(1),
        );
        assert!(!odd.contains(LOGIN) && !odd.contains("Name") && !odd.contains("Seller") && !odd.contains("POESESSID"), "{odd}");
        assert!(odd.len() < 300, "{odd}");
    }

    #[test]
    fn tells_an_ignored_login_from_the_listings_only_when_sure() {
        let offer = |seller: &str, ticket: Value| json!({ "id": "x", "listing": { "account": { "name": seller }, "hideout_token": ticket }, "item": {} });
        let none = |seller: &str| offer(seller, Value::Null);
        let without = json!([none("A#1"), none("B#2"), none("C#3")]);
        assert_eq!(recognised(&without, true), Some(Sign::NoTickets));
        // One ticket among them, on an offer to buy at once or in person: the account is known.
        assert_eq!(recognised(&json!([none("A#1"), none("B#2"), offer("C#3", "ticket".into())]), true), Some(Sign::Tickets));
        let in_person = json!({ "listing": { "account": { "name": "D#4" }, "whisper_token": "ticket" } });
        assert_eq!(recognised(&json!([none("A#1"), in_person]), false), Some(Sign::Tickets));
        // Nothing sure: a search that isn't only of Instant Buyout, no listing left, too few, or one seller.
        assert_eq!(recognised(&without, false), None);
        for unsure in [json!([]), Value::Null, json!([null, null, null]), json!([none("A#1"), none("B#2"), null]), json!([none("A#1"), none("A#1"), none("A#1"), none("A#1")]), json!([{}, {}, {}])] {
            assert_eq!(recognised(&unsure, true), None, "{unsure}");
        }
    }

    #[test]
    fn only_the_api_itself_refuses_a_login() {
        let refusal = |status: u16, body: &str| is_refusal(reqwest::StatusCode::from_u16(status).unwrap(), body.as_bytes());
        let error = r#"{"error":{"code":8,"message":"Unauthorized"}}"#;
        assert!(refusal(401, error) && refusal(403, error));
        // Cloudflare's page, an empty answer, an outage, a bad search, a wait.
        for (status, body) in [(403, "<!DOCTYPE html><title>Just a moment...</title>"), (401, ""), (403, "{}"), (503, "<html>"), (500, error), (400, error), (429, error), (200, error)] {
            assert!(!refusal(status, body), "{status} {body}");
        }
    }

    /// The limits the site gave on 27 and 28 December 2026, with a login it knew and with one it no longer did.
    #[test]
    fn the_limits_of_a_search_tell_if_the_account_is_known() {
        let known = [("X-Rate-Limit-Rules", "Account,Ip"), ("X-Rate-Limit-Account", "3:5:60"), ("X-Rate-Limit-Ip", "8:10:60,15:60:120,60:300:1800,600:10800:3600")];
        let visitor = [("X-Rate-Limit-Rules", "Ip"), ("X-Rate-Limit-Ip", "5:10:60,15:60:300,30:300:1800,600:21600:3600")];
        assert_eq!(account_limits(&headers(&known)), Some(true));
        assert_eq!(account_limits(&headers(&visitor)), Some(false));
        // None given, or not readable: nothing said.
        for nothing in [&[][..], &[("X-Rate-Limit-Rules", "Ip")], &[("X-Rate-Limit-Rules", "Ip"), ("X-Rate-Limit-Ip", "x")]] {
            assert_eq!(account_limits(&headers(nothing)), None);
        }
    }

    #[test]
    fn the_log_tells_a_renewed_session_without_its_value() {
        let other = "f".repeat(32);
        let sent = HeaderValue::from_str(&format!("POESESSID={LOGIN}")).unwrap();
        let given = |cookies: &[&str]| {
            let mut all = HeaderMap::new();
            for cookie in cookies {
                all.append(SET_COOKIE, HeaderValue::from_str(cookie).unwrap());
            }
            session_given(&all, &sent)
        };
        assert_eq!(given(&[]), None);
        assert_eq!(given(&["__cf_bm=x; path=/"]), None);
        assert_eq!(given(&["__cf_bm=x", &format!("POESESSID={LOGIN}; path=/; HttpOnly")]), Some("the same session"));
        assert_eq!(given(&[&format!("POESESSID={other}; path=/")]), Some("another session"));
        let line = measure(true, LoginState::Unknown, 200, false, &headers(&[]), given(&[&format!("POESESSID={other}")]), secs(1));
        assert!(line.ends_with("; retry-after none; the site gives another session; 1000 ms") && !line.contains(&other), "{line}");
    }

    #[test]
    fn a_refused_or_limited_search_is_sent_once() {
        let end = "Connection: close\r\nContent-Length: 0\r\n\r\n";
        let client = builder().redirect(reqwest::redirect::Policy::none()).retry(reqwest::retry::never()).build().unwrap();
        // Not three searches with the login at once: the limits before the first answer hold the third back.
        for (kind, status) in [(Kind::Search, "401 Unauthorized"), (Kind::Fetch, "403 Forbidden"), (Kind::Exchange, "500 Internal Server Error")] {
            let (url, count) = fake_site(Box::leak(format!("HTTP/1.1 {status}\r\n{end}").into_boxed_str()));
            let answer = tauri::async_runtime::block_on(ask(kind, true, client.post(&url).body("{}"))).unwrap();
            assert_eq!(answer.status.as_str(), &status[..3]);
            std::thread::sleep(Duration::from_millis(50));
            assert_eq!(count.load(Ordering::SeqCst), 1, "{status}");
        }
        // The site's own state gives a longer wait than Retry-After: that one is told, and kept without the login.
        let limited = format!("HTTP/1.1 429 Too Many Requests\r\nRetry-After: 10\r\nX-Rate-Limit-Rules: Ip\r\nX-Rate-Limit-Ip: 5:10:60\r\nX-Rate-Limit-Ip-State: 6:10:60\r\n{end}");
        let (url, count) = fake_site(Box::leak(limited.into_boxed_str()));
        assert_eq!(tauri::async_runtime::block_on(ask(Kind::Search, true, client.post(&url).body("{}"))).err().unwrap(), "wait:60");
        assert!(tauri::async_runtime::block_on(ask(Kind::Search, false, client.post(&url).body("{}"))).err().unwrap().starts_with("wait:"));
        assert_eq!(count.load(Ordering::SeqCst), 1);
    }

    const LOGIN: &str = "0123456789abcdef0123456789abcdef";

    /// A site on this PC that gives the same answer to each connection, and how many it got.
    fn fake_site(answer: &'static str) -> (String, std::sync::Arc<std::sync::atomic::AtomicUsize>) {
        use std::io::{Read, Write};
        let listener = std::net::TcpListener::bind("127.0.0.1:0").unwrap();
        let url = format!("http://{}/", listener.local_addr().unwrap());
        let count = std::sync::Arc::new(std::sync::atomic::AtomicUsize::new(0));
        let seen = count.clone();
        std::thread::spawn(move || {
            for stream in listener.incoming() {
                let Ok(mut stream) = stream else { return };
                seen.fetch_add(1, Ordering::SeqCst);
                let _ = stream.read(&mut [0; 4096]);
                let _ = stream.write_all(answer.as_bytes());
            }
        });
        (url, count)
    }

    #[test]
    fn one_travel_is_one_request_whatever_the_answer() {
        const END: &str = "Connection: close\r\nContent-Length: 0\r\n\r\n";
        let answers: [(&'static str, Option<u16>); 6] = [
            (concat!("HTTP/1.1 200 OK\r\nConnection: close\r\nContent-Length: 16\r\n\r\n", r#"{"success":true}"#), Some(200)),
            ("HTTP/1.1 401 Unauthorized\r\n", Some(401)),
            ("HTTP/1.1 403 Forbidden\r\n", Some(403)),
            ("HTTP/1.1 302 Found\r\nLocation: /elsewhere\r\n", Some(302)),
            ("HTTP/1.1 500 Internal Server Error\r\n", Some(500)),
            // Cut without an answer.
            ("", None),
        ];
        // As login_client, but this fake site has no HTTPS.
        let client = builder().redirect(reqwest::redirect::Policy::none()).retry(reqwest::retry::never()).build().unwrap();
        let ask_once = |answer: &'static str| {
            let (url, count) = fake_site(answer);
            let got = tauri::async_runtime::block_on(ask(Kind::Travel, true, client.post(&url).body("{}")));
            std::thread::sleep(Duration::from_millis(50));
            assert_eq!(count.load(Ordering::SeqCst), 1, "{answer}");
            (url, count, got)
        };
        for (answer, status) in answers {
            let whole = if answer.is_empty() || answer.contains("200 OK") { answer } else { Box::leak(format!("{answer}{END}").into_boxed_str()) };
            assert_eq!(ask_once(whole).2.ok().map(|a| a.status.as_u16()), status, "{answer}");
        }
        // 429: then nothing is sent until the time the site gave.
        let (url, count, got) = ask_once(Box::leak(format!("HTTP/1.1 429 Too Many Requests\r\nRetry-After: 77\r\n{END}").into_boxed_str()));
        assert_eq!(got.err().unwrap(), "wait:77");
        let again = tauri::async_runtime::block_on(ask(Kind::Travel, true, client.post(&url).body("{}")));
        assert!(again.err().unwrap().starts_with("wait:"));
        assert_eq!(count.load(Ordering::SeqCst), 1);
    }

    #[test]
    fn no_travel_while_it_is_off_even_with_a_login() {
        assert_eq!(travel_login(true, || Some(LOGIN.into())), Some(LOGIN.to_string()));
        assert_eq!(travel_login(true, || None), None);
        assert_eq!(travel_login(false, || panic!("read")), None);
    }

    #[test]
    fn a_second_travel_is_refused_while_the_first_waits() {
        let flag = AtomicBool::new(false);
        let first = OneTravel::begin(&flag).unwrap();
        assert_eq!(OneTravel::begin(&flag).err().unwrap(), IN_PROGRESS);
        // The refused one doesn't free the place of the first.
        assert!(OneTravel::begin(&flag).is_err());
        drop(first);
        assert!(OneTravel::begin(&flag).is_ok());
    }

    #[test]
    fn answers_are_told_in_fixed_words() {
        let answer = |status: u16, body: &str| travel_answer(reqwest::StatusCode::from_u16(status).unwrap(), body.as_bytes());
        assert_eq!(answer(200, r#"{"success":true}"#), Ok(()));
        for status in [401, 403] {
            let told = answer(status, r#"{"error":{"code":8,"message":"Unauthorized"}}"#).unwrap_err();
            assert!([trade_session::DENIED, trade_session::STOPPED].contains(&told.as_str()), "{told}");
            // Not the API's words: nothing about the login.
            assert_eq!(answer(status, LOGIN), Err(NOT_ACCEPTED.into()));
        }
        for (status, body) in [(200, r#"{"success":false}"#), (200, r#"{"error":{"message":"x"}}"#), (200, "<html>"), (302, ""), (400, LOGIN), (404, "{}"), (500, "")] {
            assert_eq!(answer(status, body), Err(NOT_ACCEPTED.into()), "{status} {body}");
        }
    }

    #[test]
    fn the_login_only_goes_to_the_site_over_https() {
        let client = login_client().unwrap();
        for url in [
            "http://www.pathofexile.com/api/trade2/whisper", "https://pathofexile.com/", "https://api.pathofexile.com/", "https://www.pathofexile.com.example.org/",
            "https://www.pathofexile.com:8443/", "https://github.com/andyanthoine/LazyPoe2", "https://poe.ninja/",
        ] {
            let error = with_login(client.get(url), LOGIN).expect_err(url);
            assert!(!error.contains(LOGIN));
        }
        let request = travel_request(&client, LOGIN, "ticket").unwrap().build().unwrap();
        assert_eq!(request.url().as_str(), "https://www.pathofexile.com/api/trade2/whisper");
        assert_eq!(request.headers()[COOKIE].to_str().unwrap(), format!("POESESSID={LOGIN}"));
        assert_eq!(request.body().unwrap().as_bytes().unwrap(), br#"{"token":"ticket"}"#);
        // Not in what the HTTP library prints of a request.
        assert!(!format!("{request:?}").contains(LOGIN));
        // The client's own name (`identifies_itself`): nothing here takes its place.
        assert!(!request.headers().contains_key("user-agent"));
        assert!(format!("{client:?}").contains(USER_AGENT));
    }

    /// Read from a local server standing for the site: nothing is sent to pathofexile.com.
    #[test]
    fn identifies_itself() {
        use std::io::{Read, Write};
        let server = std::net::TcpListener::bind("127.0.0.1:0").unwrap();
        let url = format!("http://{}/", server.local_addr().unwrap());
        let received = std::thread::spawn(move || {
            let (mut stream, _) = server.accept().unwrap();
            let mut request = Vec::new();
            let mut chunk = [0; 1024];
            while !request.windows(4).any(|w| w == b"\r\n\r\n") {
                let read = stream.read(&mut chunk).unwrap();
                assert!(read > 0, "the request was cut");
                request.extend_from_slice(&chunk[..read]);
            }
            stream.write_all(b"HTTP/1.1 200 OK\r\nContent-Length: 0\r\nConnection: close\r\n\r\n").unwrap();
            String::from_utf8(request).unwrap()
        });
        tauri::async_runtime::block_on(async { client().unwrap().get(url).send().await }).unwrap();
        let request = received.join().unwrap();
        let agents: Vec<_> = request.lines().filter_map(|l| l.split_once(": ").filter(|(name, _)| name.eq_ignore_ascii_case("user-agent"))).map(|(_, value)| value).collect();
        let version = env!("CARGO_PKG_VERSION");
        assert_eq!(agents, [format!("LazyPoe2/{version} (contact: https://github.com/andyanthoine/LazyPoe2)")]);
        // No registration with GGG to claim, no browser to pretend to be.
        assert!(!agents[0].contains("OAuth") && !agents[0].contains("Mozilla"));
    }

    #[test]
    fn encodes_the_league() {
        assert_eq!(urlencode("Conquerors of Wraeclast"), "Conquerors%20of%20Wraeclast");
    }
}
