"use client";

import Link from "next/link";
import { useState } from "react";
import { concertsHref } from "@/lib/concerts-query";
import { ConcertImage } from "../concert-bits";
import styles from "./Cities.module.css";

const CITIES = [
  { name: "London", photo: "city-london", alt: "An open-air concert by the river at sunset" },
  { name: "New York", photo: "city-new-york", alt: "A rooftop show under the city skyline" },
  { name: "Tokyo", photo: "city-tokyo", alt: "A band on a small stage in neon light" },
  { name: "Berlin", photo: "city-berlin", alt: "Lasers over a crowd in a concrete hall" },
  { name: "Mumbai", photo: "city-mumbai", alt: "A rooftop concert over the bay at dusk" },
  { name: "São Paulo", photo: "city-sao-paulo", alt: "Confetti over a big open-air stage" },
];

export function Cities() {
  const [active, setActive] = useState(0);

  return (
    <section className={styles.section} aria-labelledby="cities-title">
      <div className={styles.wrap}>
        <div className={styles.list}>
          <h2 id="cities-title" className={styles.kicker}>
            Pick your city
          </h2>
          <ul className={styles.cities}>
            {CITIES.map((city, i) => (
              <li key={city.name}>
                <Link
                  href={concertsHref({ city: city.name })}
                  className={styles.city}
                  data-active={i === active}
                  onMouseEnter={() => setActive(i)}
                  onFocus={() => setActive(i)}
                >
                  <span className={styles.index} aria-hidden="true">
                    {String(i + 1).padStart(2, "0")}
                  </span>
                  <span className={styles.name}>{city.name}</span>
                  <span className={styles.thumb} aria-hidden="true">
                    <ConcertImage src={`/images/${city.photo}.webp`} alt="" sizes="96px" />
                  </span>
                  <span className={styles.go}>
                    Shows in {city.name}
                    <svg aria-hidden="true" viewBox="0 0 24 24" width="18" height="18">
                      <path
                        d="M5 12h14M13 6l6 6-6 6"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="2"
                      />
                    </svg>
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </div>

        <div className={styles.frame} aria-hidden="true">
          {CITIES.map((city, i) => (
            <div key={city.name} className={styles.slide} data-active={i === active}>
              <ConcertImage
                src={`/images/${city.photo}.webp`}
                alt={city.alt}
                sizes="(max-width: 900px) 0px, 45vw"
                className={styles.img}
              />
            </div>
          ))}
          <p className={styles.caption}>{CITIES[active].name}</p>
        </div>
      </div>
    </section>
  );
}
