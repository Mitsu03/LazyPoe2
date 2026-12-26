//! The last answers of the trade site, kept in memory for a short while: the same search asked again
//! (the overlay reopened on the same item, a view left and opened again, Search pressed twice) isn't
//! sent twice. The user sees the result's age, and can refresh it for real.
//!
//! - A search is only reused in the same mode: with the user's login, or without.
//! - Listings asked for with the login are never kept: they carry travel tickets, which expire.
//! - Never written to a file or a log.

use std::sync::Mutex;
use std::time::{Duration, Instant};

use serde_json::Value;

/// How long an answer is reused.
pub const KEEP: Duration = Duration::from_secs(120);
/// Answers kept at most: the oldest leaves first.
const MOST: usize = 40;

#[derive(Clone, PartialEq)]
pub enum Key {
    Search { account: bool, league: String, query: String },
    /// Listings asked for without a login.
    Listings { search: String, ids: Vec<String> },
}

struct Entry {
    key: Key,
    at: Instant,
    answer: Value,
}

pub struct Cache(Vec<Entry>);

impl Cache {
    const fn new() -> Self {
        Self(Vec::new())
    }

    /// The answer kept for this, and its age.
    fn get(&mut self, key: &Key, now: Instant) -> Option<(Value, Duration)> {
        self.0.retain(|e| now.duration_since(e.at) < KEEP);
        self.0.iter().find(|e| e.key == *key).map(|e| (e.answer.clone(), now.duration_since(e.at)))
    }

    fn put(&mut self, key: Key, answer: &Value, now: Instant) {
        // The same search keeps its id on the trade site: listings read before it was refreshed go too.
        let id = answer["id"].as_str().filter(|_| matches!(key, Key::Search { .. }));
        self.0.retain(|e| e.key != key && !matches!(&e.key, Key::Listings { search, .. } if Some(search.as_str()) == id));
        if self.0.len() >= MOST {
            self.0.remove(0);
        }
        self.0.push(Entry { key, at: now, answer: answer.clone() });
    }
}

static CACHE: Mutex<Cache> = Mutex::new(Cache::new());

pub fn get(key: &Key) -> Option<(Value, Duration)> {
    CACHE.lock().unwrap_or_else(|e| e.into_inner()).get(key, Instant::now())
}

pub fn put(key: Key, answer: &Value) {
    CACHE.lock().unwrap_or_else(|e| e.into_inner()).put(key, answer, Instant::now());
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    fn search(account: bool, league: &str, query: &str) -> Key {
        Key::Search { account, league: league.into(), query: query.into() }
    }
    fn listings(search: &str) -> Key {
        Key::Listings { search: search.into(), ids: vec!["a".into()] }
    }

    #[test]
    fn only_the_same_search_is_reused_and_not_for_long() {
        let start = Instant::now();
        let mut cache = Cache::new();
        cache.put(search(false, "Standard", "{}"), &json!({ "id": "s" }), start);
        let later = start + Duration::from_secs(45);
        assert_eq!(cache.get(&search(false, "Standard", "{}"), later), Some((json!({ "id": "s" }), Duration::from_secs(45))));
        // With the login, in another league, or another search: not the same.
        for other in [search(true, "Standard", "{}"), search(false, "Hardcore", "{}"), search(false, "Standard", "{\"a\":1}")] {
            assert!(cache.get(&other, later).is_none());
        }
        // Reusing it doesn't make it younger.
        assert!(cache.get(&search(false, "Standard", "{}"), start + KEEP).is_none());
        assert!(cache.0.is_empty());
    }

    #[test]
    fn a_refreshed_search_forgets_the_listings_read_before() {
        let now = Instant::now();
        let mut cache = Cache::new();
        cache.put(search(false, "Standard", "{}"), &json!({ "id": "s" }), now);
        cache.put(listings("s"), &json!([1]), now);
        cache.put(listings("other"), &json!([2]), now);
        assert!(cache.get(&listings("s"), now).is_some());
        cache.put(search(false, "Standard", "{}"), &json!({ "id": "s", "total": 2 }), now);
        assert!(cache.get(&listings("s"), now).is_none());
        assert!(cache.get(&listings("other"), now).is_some());
        assert_eq!(cache.get(&search(false, "Standard", "{}"), now).unwrap().0["total"], 2);
    }

    #[test]
    fn stays_small() {
        let now = Instant::now();
        let mut cache = Cache::new();
        for i in 0..100 {
            cache.put(search(false, "Standard", &i.to_string()), &json!({}), now);
        }
        assert_eq!(cache.0.len(), MOST);
        assert!(cache.get(&search(false, "Standard", "99"), now).is_some());
    }
}
