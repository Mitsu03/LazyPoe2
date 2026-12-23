//! Price check results from the official trade site (search, then fetch the cheapest listings), at
//! the addresses its own pages use: they aren't in GGG's list of documented APIs.
//! Called from here and not from the webview, which the trade site doesn't
//! allow (no CORS). Only on the user's request (opening the price check, or its Search button),
//! two requests a check, within the limits the trade site sends back in its headers.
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
use tauri_plugin_http::reqwest::header::{COOKIE, HeaderValue};

use crate::trade_session;

const API: &str = "https://www.pathofexile.com/api/trade2";
/// Listings fetched in one request (the API's maximum).
const FETCH_MAX: usize = 10;

/// One limit: at most `max` requests in `period`.
#[derive(Clone, Copy)]
struct Rule {
    max: usize,
    period: Duration,
}

/// The limits of one kind of request (search or fetch), as the trade site last gave them.
struct Limiter {
    rules: Vec<Rule>,
    sent: VecDeque<Instant>,
    blocked_until: Option<Instant>,
}

impl Limiter {
    fn new(rules: &[(usize, u64)]) -> Self {
        Self {
            rules: rules.iter().map(|&(max, secs)| Rule { max, period: Duration::from_secs(secs) }).collect(),
            sent: VecDeque::new(),
            blocked_until: None,
        }
    }

    /// Seconds to wait before the next request, or None when it can go now.
    fn wait(&mut self, now: Instant) -> Option<u64> {
        if let Some(until) = self.blocked_until {
            if until > now {
                return Some((until - now).as_secs() + 1);
            }
            self.blocked_until = None;
        }
        let longest = self.rules.iter().map(|r| r.period).max().unwrap_or_default();
        while self.sent.front().is_some_and(|&t| now.duration_since(t) > longest) {
            self.sent.pop_front();
        }
        self.rules
            .iter()
            .filter_map(|rule| {
                let recent: Vec<_> = self.sent.iter().filter(|&&t| now.duration_since(t) < rule.period).collect();
                // One request of margin: other tools of the user (the trade site itself) count too.
                (recent.len() + 1 >= rule.max.max(2)).then(|| (rule.period - now.duration_since(*recent[0])).as_secs() + 1)
            })
            .max()
    }

    /// Reads the limits from a response: "X-Rate-Limit-Ip: 5:10:60,15:60:300" (max:period:penalty).
    fn learn(&mut self, headers: &reqwest::header::HeaderMap, now: Instant) {
        let text = |name: &str| headers.get(name).and_then(|v| v.to_str().ok()).map(str::to_string);
        let Some(policies) = text("x-rate-limit-rules") else { return };
        let mut rules = Vec::new();
        for policy in policies.split(',') {
            let parse = |s: String| -> Vec<Vec<u64>> {
                s.split(',').map(|r| r.split(':').filter_map(|n| n.parse().ok()).collect()).collect()
            };
            let limits = text(&format!("x-rate-limit-{policy}")).map(parse).unwrap_or_default();
            let states = text(&format!("x-rate-limit-{policy}-state")).map(parse).unwrap_or_default();
            for (i, limit) in limits.iter().enumerate() {
                let [max, period, ..] = limit[..] else { continue };
                rules.push(Rule { max: max as usize, period: Duration::from_secs(period) });
                // Already restricted (state's third number): wait as long as the site says.
                if let Some(&[_, _, restricted]) = states.get(i).map(|s| &s[..])
                    && restricted > 0
                {
                    self.blocked_until = Some(now + Duration::from_secs(restricted));
                }
            }
        }
        if !rules.is_empty() {
            self.rules = rules;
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
        search: Limiter::new(&[(5, 10), (15, 60), (30, 300)]),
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

/// Sends one request within the limits, or says how long to wait.
async fn send(kind: Kind, request: reqwest::RequestBuilder) -> Result<Value, String> {
    let (status, body) = ask(kind, request).await?;
    read(status, &body)
}

/// A search's listings or offers: with the login when travel is on, so that they carry their ticket.
async fn send_for_listings(app: &AppHandle, kind: Kind, request: impl Fn(reqwest::Client) -> reqwest::RequestBuilder) -> Result<Value, String> {
    let Some(login) = trade_session::usable(app) else { return send(kind, request(client()?)).await };
    let (status, body) = ask(kind, with_login(request(login_client()?), &login)?).await?;
    if is_refusal(status) {
        trade_session::refused();
    }
    read(status, &body)
}

fn is_refusal(status: reqwest::StatusCode) -> bool {
    matches!(status.as_u16(), 401 | 403)
}

fn read(status: reqwest::StatusCode, body: &[u8]) -> Result<Value, String> {
    let json: Value = serde_json::from_slice(body).map_err(|_| format!("the trade site answered {status}"))?;
    if !status.is_success() {
        let message = json["error"]["message"].as_str().unwrap_or("error");
        return Err(format!("the trade site answered {status}: {message}"));
    }
    Ok(json)
}

async fn ask(kind: Kind, request: reqwest::RequestBuilder) -> Result<(reqwest::StatusCode, Vec<u8>), String> {
    if let Some(secs) = with_limiter(kind, |l| l.wait(Instant::now())) {
        return Err(format!("wait:{secs}"));
    }
    with_limiter(kind, |l| l.sent.push_back(Instant::now()));
    let response = request.send().await.map_err(|e| e.to_string())?;
    let now = Instant::now();
    with_limiter(kind, |l| l.learn(response.headers(), now));
    let status = response.status();
    if status.as_u16() == 429 {
        let secs = response.headers().get("retry-after").and_then(|v| v.to_str().ok()?.parse().ok()).unwrap_or(60);
        with_limiter(kind, |l| l.blocked_until = Some(now + Duration::from_secs(secs)));
        return Err(format!("wait:{secs}"));
    }
    Ok((status, response.bytes().await.map_err(|e| e.to_string())?.to_vec()))
}

/// Searches the trade site: { id, total, result: [listing ids, cheapest first] }.
#[tauri::command]
pub async fn trade_search(league: String, query: Value) -> Result<Value, String> {
    let url = format!("{API}/search/poe2/{}", urlencode(&league));
    crate::debug::line(format!("[trade] search in {league}"));
    let result = send(Kind::Search, client()?.post(url).header("Content-Type", "application/json").body(query.to_string())).await?;
    crate::debug::line(format!("[trade] {} results", result["total"]));
    Ok(result)
}

/// The sellers of a currency-like item on the trade site's exchange (cheapest first, up to 100,
/// with their offers): { total, result: { id: listing } }.
#[tauri::command]
pub async fn trade_exchange(app: AppHandle, league: String, query: Value) -> Result<Value, String> {
    let url = format!("{API}/exchange/poe2/{}", urlencode(&league));
    crate::debug::line(format!("[trade] exchange in {league}"));
    let request = |client: reqwest::Client| client.post(&url).header("Content-Type", "application/json").body(query.to_string());
    let result = send_for_listings(&app, Kind::Exchange, request).await?;
    crate::debug::line(format!("[trade] {} exchange offers", result["total"]));
    Ok(result)
}

/// The listings (price, seller, item) of up to 10 ids of a search.
#[tauri::command]
pub async fn trade_fetch(app: AppHandle, search_id: String, ids: Vec<String>) -> Result<Value, String> {
    if ids.is_empty() || ids.len() > FETCH_MAX || !ids.iter().chain([&search_id]).all(|s| s.chars().all(|c| c.is_ascii_alphanumeric() || c == '-' || c == '_')) {
        return Err("bad listing ids".into());
    }
    let url = format!("{API}/fetch/{}?query={search_id}", ids.join(","));
    Ok(send_for_listings(&app, Kind::Fetch, |client| client.get(&url)).await?["result"].take())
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
    if is_refusal(status) {
        return Err(trade_session::REFUSED.into());
    }
    let accepted = status.is_success() && serde_json::from_slice::<Value>(body).is_ok_and(|answer| answer["success"].as_bool() != Some(false) && answer["error"].is_null());
    if accepted { Ok(()) } else { Err(NOT_ACCEPTED.into()) }
}

/// Travel to the seller's hideout: one click of the user, one request.
#[tauri::command]
pub async fn trade_travel(app: AppHandle, token: String) -> Result<(), String> {
    let _one = OneTravel::begin(&TRAVELLING)?;
    if trade_session::is_refused() {
        return Err(trade_session::REFUSED.into());
    }
    let login = trade_session::usable(&app).ok_or(NO_LOGIN)?;
    if token.is_empty() {
        return Err(NO_TICKET.into());
    }
    match ask(Kind::Travel, travel_request(&login_client()?, &login, &token)?).await {
        Ok((status, body)) => {
            crate::debug::line(format!("[trade] travel to hideout: the site answered {}", status.as_u16()));
            if is_refusal(status) {
                trade_session::refused();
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

    #[test]
    fn waits_before_the_limit() {
        let now = Instant::now();
        let mut limiter = Limiter::new(&[(3, 10)]);
        assert_eq!(limiter.wait(now), None);
        limiter.sent.push_back(now);
        assert_eq!(limiter.wait(now), None);
        limiter.sent.push_back(now);
        // 2 sent of 3: the margin keeps the third for the user's own use of the site.
        assert_eq!(limiter.wait(now + Duration::from_secs(1)), Some(10));
        assert_eq!(limiter.wait(now + Duration::from_secs(11)), None);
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
            let got = tauri::async_runtime::block_on(ask(Kind::Travel, client.post(&url).body("{}")));
            std::thread::sleep(Duration::from_millis(50));
            assert_eq!(count.load(Ordering::SeqCst), 1, "{answer}");
            (url, count, got)
        };
        for (answer, status) in answers {
            let whole = if answer.is_empty() || answer.contains("200 OK") { answer } else { Box::leak(format!("{answer}{END}").into_boxed_str()) };
            assert_eq!(ask_once(whole).2.ok().map(|(s, _)| s.as_u16()), status, "{answer}");
        }
        // 429: then nothing is sent until the time the site gave.
        let (url, count, got) = ask_once(Box::leak(format!("HTTP/1.1 429 Too Many Requests\r\nRetry-After: 77\r\n{END}").into_boxed_str()));
        assert_eq!(got.unwrap_err(), "wait:77");
        let again = tauri::async_runtime::block_on(ask(Kind::Travel, client.post(&url).body("{}")));
        assert!(again.unwrap_err().starts_with("wait:"));
        assert_eq!(count.load(Ordering::SeqCst), 1);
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
            assert_eq!(answer(status, LOGIN), Err(trade_session::REFUSED.into()));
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
