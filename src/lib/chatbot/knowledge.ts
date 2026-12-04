/**
 * What the Concert Connect assistant knows. Every answer describes behaviour that exists in this
 * codebase; features that do not exist are listed as such (category "unavailable") so the bot
 * says so instead of guessing. Update an entry here when the feature it describes changes.
 */

export type KnowledgeLink = { href: string; label: string };

export type KnowledgeEntry = {
  id: string;
  category:
    | "about"
    | "concerts"
    | "tickets"
    | "bookings"
    | "account"
    | "organizers"
    | "help"
    | "unavailable"
    | "smalltalk";
  /** The main question, also shown as a suggestion when listed in SUGGESTED. */
  question: string;
  /** Other ways people ask it. Matched word by word, so phrasing does not need to be exact. */
  alternatives: string[];
  /** Words or short phrases that point strongly at this entry. */
  keywords: string[];
  answer: string;
  links?: KnowledgeLink[];
};

export const KNOWLEDGE: KnowledgeEntry[] = [
  // ---- about ----
  {
    id: "what-is",
    category: "about",
    question: "What is Concert Connect?",
    alternatives: [
      "what does this site do",
      "tell me about concert connect",
      "what is this website",
      "who are you",
    ],
    keywords: ["concert connect", "about", "website", "site", "platform", "what is"],
    answer:
      "Concert Connect is where you find concerts and get tickets. Pick a show, choose how many tickets you want, and we save them for you for 2 minutes while you confirm. No one else can take them in that time, and a ticket is never sold twice.",
    links: [
      { href: "/concerts", label: "Browse concerts" },
      { href: "/#how-it-works", label: "How it works" },
    ],
  },
  {
    id: "how-it-works",
    category: "about",
    question: "How does it work?",
    alternatives: [
      "how does booking work",
      "explain the process",
      "what are the steps",
      "how do i use the site",
    ],
    keywords: ["how it works", "process", "steps", "work"],
    answer:
      "Three steps: 1) open a concert and choose how many tickets you want; 2) we save them for you for 2 minutes, with a countdown; 3) press Confirm booking before the timer ends and they're yours. If you let the timer run out or release them, they go back on sale.",
    links: [{ href: "/#how-it-works", label: "See how it works" }],
  },
  {
    id: "navigate",
    category: "help",
    question: "How do I find my way around the site?",
    alternatives: ["where is the menu", "how to navigate", "what pages are there", "site map"],
    keywords: ["navigate", "navigation", "menu", "pages", "find my way"],
    answer:
      "The top bar has Home and Concerts, plus Log in and Sign up. Once you're logged in you'll also see My bookings, and organizers get a Dashboard. On a phone, these are behind the menu button in the top-right corner.",
    links: [
      { href: "/concerts", label: "Concerts" },
      { href: "/my-bookings", label: "My bookings" },
    ],
  },

  // ---- concerts ----
  {
    id: "find-concerts",
    category: "concerts",
    question: "How do I find upcoming concerts?",
    alternatives: [
      "show me concerts",
      "what concerts are on",
      "upcoming shows",
      "list events",
      "whats on",
    ],
    keywords: ["upcoming", "coming up", "concerts", "browse", "discover", "on sale", "whats on"],
    answer:
      "The Concerts page lists every concert on sale, soonest first. Each card shows the artist, date, venue and city, and you can open any of them to see details and get tickets.",
    links: [{ href: "/concerts", label: "Browse concerts" }],
  },
  {
    id: "search",
    category: "concerts",
    question: "How do I search for concerts in my city?",
    alternatives: [
      "search concerts",
      "filter by city",
      "concerts near me",
      "find shows in london",
      "filter events",
    ],
    keywords: ["search", "filter", "city", "near me", "location", "where"],
    answer:
      "On the Concerts page, type a city in the search box, or tap one of the city buttons under it. The list then shows only concerts in that city. Clear the search to see every city again.",
    links: [{ href: "/concerts", label: "Search concerts" }],
  },
  {
    id: "details",
    category: "concerts",
    question: "How do I see the details of a concert?",
    alternatives: [
      "concert information",
      "venue and date",
      "what time does it start",
      "show details",
    ],
    keywords: ["details", "information", "info", "venue", "date", "time", "doors", "description"],
    answer:
      "Open any concert from the Concerts page. Its page shows the date and start time, the venue and city, a description from the organizer, and how many tickets are left. The ticket count refreshes on its own while you're on the page.",
    links: [{ href: "/concerts", label: "Pick a concert" }],
  },
  {
    id: "availability",
    category: "concerts",
    question: "How many tickets are left?",
    alternatives: [
      "is it sold out",
      "ticket availability",
      "are there tickets left",
      "check availability",
    ],
    keywords: ["left", "available", "availability", "sold out", "remaining"],
    answer:
      "Each concert's page shows how many tickets are left, and it refreshes while you're there. When it reaches zero the concert is sold out, but tickets come back on sale if someone lets theirs go or cancels a booking.",
    links: [{ href: "/concerts", label: "See concerts" }],
  },

  // ---- tickets ----
  {
    id: "book",
    category: "tickets",
    question: "How do I book tickets?",
    alternatives: [
      "buy tickets",
      "how to get tickets",
      "reserve tickets",
      "purchase a ticket",
      "i want to book",
    ],
    keywords: ["book", "booking", "buy", "purchase", "reserve", "get tickets"],
    answer:
      "Open a concert, choose how many tickets you want with the − and + buttons, and press Get tickets. We save them for you for 2 minutes. On the next page, press Confirm booking before the countdown ends. You need to be logged in to get tickets.",
    links: [
      { href: "/concerts", label: "Choose a concert" },
      { href: "/login", label: "Log in" },
    ],
  },
  {
    id: "how-many",
    category: "tickets",
    question: "How many tickets can I book?",
    alternatives: [
      "is there a ticket limit",
      "maximum tickets",
      "can i buy all the tickets",
      "limit per order",
    ],
    keywords: ["how many", "limit", "maximum", "max", "quantity"],
    answer:
      "There's no per-order limit: you can take as many tickets as are left for that concert. The ticket picker won't go above the number available.",
  },
  {
    id: "timer",
    category: "tickets",
    question: "How long are my tickets saved?",
    alternatives: [
      "what is the countdown",
      "how much time do i have",
      "timer",
      "how long do i have to confirm",
    ],
    keywords: ["timer", "countdown", "2 minutes", "minutes", "how long", "time left", "saved"],
    answer:
      "Your tickets are saved for 2 minutes. The countdown comes from our server's clock, so refreshing the page doesn't reset it. It turns red in the last 30 seconds. Confirm before it ends to book them.",
  },
  {
    id: "expired",
    category: "tickets",
    question: "What happens if the timer runs out?",
    alternatives: ["my time ran out", "tickets expired", "i was too slow", "countdown ended"],
    keywords: ["ran out", "expired", "expire", "too late", "timed out", "ended"],
    answer:
      "If the 2 minutes run out before you confirm, the tickets go back on sale for other fans and nothing is booked. You can go back to the concert and try again if tickets are still left.",
    links: [{ href: "/concerts", label: "Back to concerts" }],
  },
  {
    id: "release",
    category: "tickets",
    question: "Can I let my saved tickets go?",
    alternatives: ["release tickets", "i changed my mind", "dont want them anymore", "undo"],
    keywords: ["release", "let go", "changed my mind", "give back"],
    answer:
      "Yes. While the countdown is running, press Release tickets on the tickets page. They go straight back on sale and nothing is booked.",
  },
  {
    id: "confirm",
    category: "tickets",
    question: "How do I confirm my booking?",
    alternatives: ["finish my booking", "complete purchase", "checkout", "confirm tickets"],
    keywords: [
      "confirm",
      "confirmation",
      "complete",
      "finish",
      "checkout",
      "confirm booking",
      "confirm ticket",
    ],
    answer:
      "After you press Get tickets you land on a page with a 2-minute countdown. Press Confirm booking there. You'll see “You're going” with a booking reference, and the booking appears in My bookings. Pressing confirm twice won't book you twice.",
    links: [{ href: "/my-bookings", label: "My bookings" }],
  },
  {
    id: "payment",
    category: "unavailable",
    question: "How do I pay?",
    alternatives: ["payment methods", "credit card", "how much do tickets cost", "price", "paypal"],
    keywords: ["pay", "payment", "card", "price", "cost", "money", "fee", "paypal", "upi"],
    answer:
      "Concert Connect doesn't take payments. Getting and confirming tickets is free on this site, and there's no checkout or card details.",
  },

  // ---- bookings ----
  {
    id: "my-tickets",
    category: "bookings",
    question: "Where can I see my bookings?",
    alternatives: ["view my tickets", "my reservations", "booking history", "where are my tickets"],
    keywords: ["my tickets", "my bookings", "my holds", "reservations", "history", "orders"],
    answer:
      "Go to My bookings (in the top bar once you're logged in). At the top are tickets still waiting for you to confirm, with their countdown; below are your bookings with the concert, date, venue, number of tickets and booking reference.",
    links: [{ href: "/my-bookings", label: "My bookings" }],
  },
  {
    id: "cancel",
    category: "bookings",
    question: "How do I cancel a booking?",
    alternatives: [
      "cancel my tickets",
      "cancel reservation",
      "i cant go anymore",
      "remove booking",
    ],
    keywords: ["cancel", "cancellation", "cant go", "remove", "cancel booking", "cancel ticket"],
    answer:
      "In My bookings, press Cancel on the booking and confirm. The tickets go back on sale straight away. You can cancel any time before the concert starts; after that, cancelling isn't possible.",
    links: [{ href: "/my-bookings", label: "My bookings" }],
  },
  {
    id: "refund",
    category: "unavailable",
    question: "Can I get a refund?",
    alternatives: ["refund policy", "money back", "return tickets for money"],
    keywords: ["refund", "refunds", "money back", "reimburse"],
    answer:
      "Concert Connect doesn't take payments, so there's nothing to refund. If you can't go, cancel the booking in My bookings before the concert starts and the tickets go back on sale.",
    links: [{ href: "/my-bookings", label: "My bookings" }],
  },
  {
    id: "reference",
    category: "bookings",
    question: "What is my booking reference?",
    alternatives: ["booking code", "confirmation number", "ticket id"],
    keywords: ["reference", "ref", "code", "confirmation number", "booking reference"],
    answer:
      "When you confirm, you get a booking reference on the “You're going” page. It's also shown next to each booking in My bookings. I can't look up your bookings from here.",
    links: [{ href: "/my-bookings", label: "My bookings" }],
  },
  {
    id: "concert-cancelled",
    category: "bookings",
    question: "What if a concert is cancelled?",
    alternatives: ["the show was cancelled", "event cancelled", "concert called off"],
    keywords: ["concert cancelled", "show cancelled", "called off", "postponed"],
    answer:
      "If an organizer cancels a concert, it's taken off sale, and new tickets can't be saved or confirmed for it. Check My bookings for the concert's status.",
    links: [{ href: "/my-bookings", label: "My bookings" }],
  },

  // ---- account ----
  {
    id: "signup",
    category: "account",
    question: "How do I create an account?",
    alternatives: ["sign up", "register", "make an account", "join", "new account"],
    keywords: [
      "sign up",
      "signup",
      "register",
      "registration",
      "create account",
      "join",
      "account",
    ],
    answer:
      "Press Sign up in the top bar, then enter your name, email and a password of at least 8 characters. If you run concerts, tick “I organize concerts” to get an organizer account.",
    links: [{ href: "/register", label: "Sign up" }],
  },
  {
    id: "login",
    category: "account",
    question: "How do I log in?",
    alternatives: ["sign in", "login", "cant log in", "log into my account"],
    keywords: ["log in", "login", "sign in", "signin", "password"],
    answer:
      "Press Log in in the top bar and enter your email and password. If you were on a concert when you logged in, you're taken back to it. After several failed attempts, log-in is paused for a short while.",
    links: [{ href: "/login", label: "Log in" }],
  },
  {
    id: "logout",
    category: "account",
    question: "How do I log out?",
    alternatives: ["sign out", "logout"],
    keywords: ["log out", "logout", "sign out", "signout"],
    answer: "Press Log out at the right of the top bar (in the menu on a phone).",
  },
  {
    id: "forgot-password",
    category: "unavailable",
    question: "I forgot my password",
    alternatives: ["reset password", "change password", "recover account", "forgot password"],
    keywords: ["forgot", "reset", "change password", "recover"],
    answer:
      "Resetting or changing a password isn't available on Concert Connect yet. If you can't log in, you can create a new account with a different email.",
    links: [{ href: "/register", label: "Sign up" }],
  },
  {
    id: "profile",
    category: "unavailable",
    question: "Can I edit my profile?",
    alternatives: ["change my name", "update email", "account settings", "delete my account"],
    keywords: ["profile", "settings", "edit account", "change email", "delete account"],
    answer:
      "There's no profile or account settings page yet, so you can't change your name or email, or delete your account, from the site.",
  },

  // ---- organizers ----
  {
    id: "organizer",
    category: "organizers",
    question: "How do I list my own concert?",
    alternatives: [
      "i am an organizer",
      "create a concert",
      "sell tickets for my show",
      "add an event",
      "host a concert",
    ],
    keywords: [
      "organizer",
      "organiser",
      "create concert",
      "list my",
      "host",
      "add event",
      "dashboard",
      "publish",
    ],
    answer:
      "Sign up with “I organize concerts” ticked. Your Dashboard then lets you create a concert (artist, title, venue, city, date, number of tickets, optional https image link), save it as a draft or publish it. You can also edit it, check its ticket numbers, see who has tickets reserved and booked, or cancel it.",
    links: [
      { href: "/organizer", label: "Organizer dashboard" },
      { href: "/register", label: "Sign up as an organizer" },
    ],
  },
  {
    id: "draft",
    category: "organizers",
    question: "What is a draft concert?",
    alternatives: ["save as draft", "unpublished concert", "hide my concert"],
    keywords: ["draft", "unpublished", "publish"],
    answer:
      "A draft is only visible to you in your Dashboard; fans can't see it or get tickets. Press Publish when it's ready to go on sale.",
    links: [{ href: "/organizer", label: "Organizer dashboard" }],
  },
  {
    id: "capacity",
    category: "organizers",
    question: "Can I change the number of tickets for my concert?",
    alternatives: ["change capacity", "add more tickets", "reduce tickets"],
    keywords: ["capacity", "more tickets", "fewer tickets", "ticket count", "number of tickets"],
    answer:
      "Yes, use Edit details on your concert. You can't go below the number of tickets fans have already saved or booked.",
    links: [{ href: "/organizer", label: "Organizer dashboard" }],
  },

  // ---- help ----
  {
    id: "sold-twice",
    category: "help",
    question: "Can two people get the same ticket?",
    alternatives: [
      "is it safe",
      "overselling",
      "what if many people book at once",
      "double booking",
    ],
    keywords: ["same ticket", "oversold", "oversell", "double", "fair", "safe", "busy"],
    answer:
      "No. Each ticket can only be saved by one person at a time. If lots of fans try at once, each request is handled in turn, so a ticket is never sold twice.",
  },
  {
    id: "api",
    category: "help",
    question: "Is there an API?",
    alternatives: ["api documentation", "developer docs", "swagger"],
    keywords: ["api", "developer", "swagger", "docs", "documentation"],
    answer:
      "Yes. The API documentation is linked in the footer, and you can try every endpoint from that page.",
    links: [{ href: "/api/docs", label: "API documentation" }],
  },
  {
    id: "contact",
    category: "unavailable",
    question: "How do I contact support?",
    alternatives: ["customer service", "talk to a human", "email support", "phone number"],
    keywords: ["contact", "support", "help desk", "human", "phone", "email us"],
    answer:
      "There's no support contact on the site yet. I can help with finding concerts, getting tickets, bookings and accounts.",
  },
  {
    id: "seats",
    category: "unavailable",
    question: "Can I choose my seat?",
    alternatives: ["seat selection", "pick a seat", "seating plan", "vip"],
    keywords: ["seat", "seats", "seating", "row", "vip", "section"],
    answer:
      "Tickets are general admission, so there are no numbered seats to choose. You just pick how many tickets you want.",
  },
  {
    id: "transfer",
    category: "unavailable",
    question: "Can I transfer my tickets to a friend?",
    alternatives: ["give tickets to someone", "resell tickets", "send tickets"],
    keywords: ["transfer", "resell", "send", "friend", "gift", "transfer tickets"],
    answer:
      "Transferring or reselling tickets isn't available. If you can't go, cancel the booking before the concert starts so the tickets go back on sale.",
  },
  {
    id: "filters",
    category: "unavailable",
    question: "Can I filter by date, genre or price?",
    alternatives: ["sort by date", "filter by genre", "music type", "search by artist"],
    keywords: ["genre", "artist search", "sort", "date filter"],
    answer:
      "Right now you can only search by city. The Concerts page lists everything soonest first.",
    links: [{ href: "/concerts", label: "Concerts" }],
  },

  // ---- small talk ----
  {
    id: "hello",
    category: "smalltalk",
    question: "Hi",
    alternatives: ["hello", "hey", "good morning", "hi there", "yo"],
    keywords: ["hi", "hello", "hey", "hiya", "morning", "evening"],
    answer: "Hi! Ask me about concerts, getting tickets, your bookings or your account.",
  },
  {
    id: "thanks",
    category: "smalltalk",
    question: "Thanks",
    alternatives: ["thank you", "cheers", "great thanks", "awesome"],
    keywords: ["thanks", "thank", "thx", "cheers", "appreciate"],
    answer: "You're welcome! Anything else about Concert Connect?",
  },
];

export const WELCOME =
  "Hey! Welcome to Concert Connect. I'm your virtual assistant. What would you like to know?";

export const FALLBACK =
  "I'm not completely sure about that. I can help you with Concert Connect's events, bookings, tickets, and website features. Could you rephrase your question?";

/** Entry ids offered as one-tap questions when a conversation starts. */
export const SUGGESTED = ["book", "find-concerts", "timer", "cancel", "my-tickets", "organizer"];
