// The warning of "Travel to a seller's hideout" and what "More information about this" says. The
// quotes are GGG's own words, checked on the official pages on the date below: never reword them.
// What isn't a quote is ours, and says so. When the warning changes for good, raise NOTICE in
// src-tauri/src/trade_session.rs: everybody then has to accept it again.

/** Marks a text shown through t(), for the translation tests. */
const say = (text: string) => text;

export const TRAVEL_WARNING = say("⚠ Use at your own risk. This button uses a part of the Path of Exile website that GGG has not documented for other apps. GGG's rules forbid reverse-engineering those parts and say that breaking the rules can get the accounts of the developer and of the users closed. LazyPoe2 can't protect you from that and can't be held responsible.");
/** Above the login's field: what it is for, its risk, and that it is never shared. When what they say
 *  changes for good, raise LOGIN_NOTICE in trade_session.rs. */
export const LOGIN_USE = say("With your login saved, your price checks and searches go to www.pathofexile.com with your account. The site then allows more of them, not faster ones: up to 60 in 5 minutes instead of 30, still 15 a minute (measured on 27 December 2026; GGG can change this).");
export const LOGIN_RISK = say("At your own risk: GGG has not documented these searches, nor this use of your login, for other apps, and the site can link them to your account. Sign out to search without an account.");
export const LOGIN_SECRET = say("Your login is the POESESSID of the Path of Exile website. It gives access to your account: anyone who has it is logged in as you. Never share it, never post it.");
/** The same words as STOPPED in trade_session.rs. */
export const LOGIN_STOPPED = say("The trade site doesn't recognise your saved login at the moment: searches go without your account. LazyPoe2 keeps it, and tries it again later.");
/** The same words as DENIED in trade_session.rs. */
export const LOGIN_DENIED = say("The trade site refused this request, sent with your login. Nothing was changed: you can try again.");
/** Not sure yet: said quietly. */
export const LOGIN_DOUBT = say("The trade site's last answers didn't show your account. Your login is still used: nothing to do for now.");
export const LOGIN_CHANGED = say("If you logged out of pathofexile.com, or the site ended that session, only a new POESESSID will work: save it in Options → Price check.");
/** What ends a login: GGG's own words (Community_Team, 14 December 2022), then what is only a testimony. */
export const LOGIN_ENDS = say("GGG says that logging out of its website and back in changes your POESESSID and makes the previous one invalid. It doesn't say how long one lasts.");
export const LOGIN_ENDS_URL = "https://www.pathofexile.com/forum/view-thread/3328601";
export const LOGIN_LASTS = say("One player's account from 2021, not a rule of GGG: a login made with Steam ended with the browser, one made by email with “Remember me” lasted about a month.");
export const LOGIN_LASTS_URL = "https://www.pathofexile.com/forum/view-thread/3008542";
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
  say("It is sent only to www.pathofexile.com, over HTTPS: with each of your price checks and searches and the offers they ask for, and with a travel if you turned that on. The site only gives the travel ticket to a logged-in account."),
  say("It is never written in the logs, the exported files or the diagnostic info."),
  say("“Sign out” deletes it from this PC and turns travel off. “Turn off” only stops the travel: the login stays, for your searches."),
];
