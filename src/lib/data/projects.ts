import mcRankedLeaguesImg from "@/assets/projectImages/mc-ranked-leagues.webp";
import mjeksiaImg from "@/assets/projectImages/mjeksia-online.webp";
import skanderbegImg from "@/assets/projectImages/skanderbeg.webp";

const projects: {
  title: string;
  slug: string;
  description: string;
  techs: string[];
  readMore?: string;
  link?: string;
  code?: string;
  imagePath: ImageMetadata;
}[] = [
  {
    title: "MC Ranked Leagues",
    slug: "mscl-website",
    description:
      "Live standings, match history, and player stats for a Minecraft speedrunning league of 1,300 players.",
    techs: ["Astro", "React", "Convex"],
    link: "https://rankedleagues.com/",
    code: "https://github.com/mvisi/mscl-website",
    imagePath: mcRankedLeaguesImg,
  },
  {
    title: "Skanderbeg at Krujë",
    slug: "skanderbeg",
    description:
      "Ride Skanderbeg's horse across 20 km of 1443 Albania, from the walls of Krujë to the Adriatic shore.",
    techs: ["three.js", "JavaScript"],
    link: "https://skanderbeg.pages.dev/",
    imagePath: skanderbegImg,
  },
  {
    title: "Mjeksia Online",
    slug: "mjeksia-online",
    description:
      "Offline Android app for the Albanian medical state exam, with the full 3,000-question bank and mock tests.",
    techs: ["Expo", "React Native", "SQLite"],
    readMore: "/blog/mjeksiaonlinedetails/",
    code: "https://github.com/mvisi/mjeksia-online",
    imagePath: mjeksiaImg,
  },
];

// Smaller projects, listed without screenshots. No href means the repo is private.
export const moreProjects: {
  title: string;
  description: string;
  href?: string;
}[] = [
  {
    title: "Seed Explorer",
    description:
      "Minecraft world generation ported to Rust and WebAssembly, to explore MCSR Ranked seeds and replays in 3D in the browser.",
    href: "https://mcsr-browser.pages.dev/",
  },
  {
    title: "mcsrranked-sdk",
    description: "Typed TypeScript client for the MCSR Ranked API, on npm.",
    href: "https://mcsrranked-sdk.mvisi.dev/",
  },
  {
    title: "Matura Nota",
    description:
      "Instant search through national exam results for 25,000 Albanian students.",
    href: "https://mvisi.dev/matura-nota/",
  },
  {
    title: "Finelist",
    description:
      "Offline Android app for tracking and ranking the shows and films you watch.",
  },
  {
    title: "Travel Map",
    description:
      "Offline Android map of the places you've been, drawn with Skia.",
  },
  {
    title: "MCSR Ranked Mobile",
    description: "Android app for MCSR Ranked, built with Expo.",
    href: "https://github.com/mvisi/mcsr-ranked-app",
  },
  {
    title: "Hangman Ranked",
    description: "Real-time multiplayer Hangman with matchmaking and Elo.",
    href: "https://hangman-ranked.vercel.app/",
  },
  {
    title: "SpottoYT",
    description:
      "Moves Spotify playlists to YouTube Music, matching 96% of songs.",
    href: "https://github.com/mvisi/spottoyt",
  },
];

export default projects;
