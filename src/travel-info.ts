// The warning of "Travel to a seller's hideout" and what "More information about this" says. The
// quotes are GGG's own words, checked on the official pages on the date below: never reword them.
// What isn't a quote is ours, and says so. When the warning changes for good, raise NOTICE in
// src-tauri/src/trade_session.rs: everybody then has to accept it again.

/** Marks a text shown through t(), for the translation tests. */
const say = (text: string) => text;

export const TRAVEL_WARNING = say("⚠ Use at your own risk. This button uses a part of the Path of Exile website that GGG has not documented for other apps. GGG's rules forbid reverse-engineering those parts and say that breaking the rules can get the accounts of the developer and of the users closed. LazyPoe2 can't protect you from that and can't be held responsible.");
/** Under the warning: what the login is also used for. */
export const TRAVEL_SEARCHES = say("While a login is saved here, it doesn't only go with a travel: it also goes to www.pathofexile.com with each price check and each search, so the site can link them to your account. To avoid it, sign out or turn this off: searches then go without an account.");
/** The same words as IGNORED in trade_session.rs. */
export const LOGIN_STOPPED = say("Login not recognised or expired: searches go without your account. Save a new one in Options → Price check.");
export const TRAVEL_ACCEPT = say("I understand that my account could be sanctioned or banned, and I turn this on at my own risk.");

export interface Source {
  title: string;
  url: string;
  /** Word for word, in English; the French and Spanish interfaces add a translation under each. */
  quotes: string[];
}

export const SOURCES: Source[] = [
  {
    title: say("Developer docs"),
    url: "https://www.pathofexile.com/developer/docs",
    quotes: [
      say("Requests for access to any other internal website APIs or in-game resources will be denied. It is against our Terms of Use (section 7i) to reverse-engineer endpoints outside of this documentation."),
      say("Introducing features against these guidelines or our Terms of Use can result in account termination for you as well as your users."),
      say("The resulting function may only perform one action that interacts with the game"),
    ],
  },
  {
    title: say("Terms of Use (clause 7: what is forbidden without GGG's written approval; clause 17: closing an account)"),
    url: "https://www.pathofexile.com/legal/terms-of-use-and-privacy-policy",
    quotes: [
      say("Utilise any automated software or 'bots' in relation to your access or use of the Website, Materials or Services."),
      say('Knowingly perform any actions that may cause the computers used to support the Website, Materials and Services (the "Servers") to become overloaded or crash.'),
      say("Grinding Gear Games will not be required to provide you with prior notice or explanation"),
    ],
  },
  {
    title: say("GGG's announcement about POESESSID, 14 December 2022"),
    url: "https://www.pathofexile.com/forum/view-thread/3328601",
    quotes: [
      say("The secure way of granting tools access to your data is via OAuth."),
      say("sharing any login information with other people is specifically against Path of Exile's terms of use"),
    ],
  },
  {
    title: say("GGG staff on the forum, 16 February 2024"),
    url: "https://www.pathofexile.com/forum/view-thread/3491960/filter-account-type/staff",
    quotes: [say("Unfortunately, we cannot comment on the legality of third-party tools")],
  },
];

export const API_REFERENCE_URL = "https://www.pathofexile.com/developer/docs/reference";

export const NAMED = say("No. We found no official text that names or bans a “Travel to Hideout” button in an overlay. We found none that allows it either.");
export const HOW = [
  say("One click sends one request to the official trade site with your own login, as the site's own button does. No travel is asked for without your click, and nothing is sent again by itself."),
  say("The address it uses isn't in GGG's list of documented APIs."),
  say("It uses your login to the site (POESESSID), not OAuth."),
];
export const MEANING = [
  say("The most likely problem is the undocumented address, whatever the number of clicks. One click for one travel avoids automation; it does not make the address allowed."),
  say("We don't know of a ban given for this. That proves nothing: there may have been some."),
];
export const SAFEST = say("Leave it off, and use the button on the official trade site.");
export const LOGIN_FACTS = [
  say("It is encrypted on this PC: only your Windows account can read it."),
  say("It is sent only to www.pathofexile.com, over HTTPS: when you travel and, while this is on, with each of your price checks and searches and the offers they ask for. The site only gives the travel ticket to a logged-in account."),
  say("It is never written in the logs, the exported files or the diagnostic info."),
  say("“Turn off” and “Sign out” delete it from this PC."),
];
