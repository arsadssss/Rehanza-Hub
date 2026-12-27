import styles from './activity.module.css';
export function Parcel() {
  return (
    <svg
      aria-hidden="true"
      className={styles.art}
      viewBox="0 0 360 210"
      xmlns="http://www.w3.org/2000/svg"
    >
      <defs>
        <linearGradient id="front" x2=".25" y2="1">
          <stop stopColor="#ff8f22" />
          <stop offset="1" stopColor="#ff5611" />
        </linearGradient>
        <linearGradient id="side" x2=".7" y2="1">
          <stop stopColor="#de3a06" />
          <stop offset="1" stopColor="#ff7111" />
        </linearGradient>
        <linearGradient id="green" x2=".5" y2="1">
          <stop stopColor="#36e5a5" />
          <stop offset="1" stopColor="#00a874" />
        </linearGradient>
        <radialGradient id="shadow">
          <stop stopColor="#bd4d0d" stopOpacity=".32" />
          <stop offset="1" stopColor="#bd4d0d" stopOpacity="0" />
        </radialGradient>
        <path id="star" d="M0 -12Q2 -2 10 0Q2 1 0 12Q-2 2 -10 0Q-1 -2 0 -12" />
      </defs>
      <ellipse cx="180" cy="189" rx="87" ry="13" fill="url(#shadow)" />
      <g className={styles.stars} fill="#ff6a19">
        <use href="#star" x="93" y="64" />
        <use href="#star" x="269" y="141" />
        <use href="#star" x="253" y="43" fill="#ffaf11" />
        <use href="#star" x="77" y="128" fill="#ffae11" />
        <g fill="#ff8c3d">
          <circle cx="127" cy="40" r="3" />
          <circle cx="285" cy="85" r="3" />
          <circle cx="106" cy="156" r="2.8" />
        </g>
      </g>
      <g className={styles.parcel} strokeLinejoin="round">
        <path d="M119 101l62-23 59 22-62 29z" fill="#a8340a" />
        <path
          d="M119 101l-16-23 58-19 20 19zM181 78l22-19 53 17-16 24z"
          fill="#ffaf43"
          stroke="#ffc367"
          strokeWidth="2"
        />
        <g className={styles.slip}>
          <g transform="rotate(-9 179 80)">
            <rect x="146" y="29" width="72" height="103" rx="9" fill="#cf640e" opacity=".17" />
            <rect x="144" y="26" width="72" height="104" rx="8" fill="white" stroke="#ffcf9b" />
            <path
              d="M157 44h24M157 54h45M157 64h36"
              strokeLinecap="round"
              strokeWidth="5"
              stroke="#ffd5ac"
            />
            <path d="M158 80h45" stroke="#372218" strokeWidth="14" strokeDasharray="2 3 1 2 3 2" />
          </g>
        </g>
        <path d="M119 100l61 21v67l-54-21q-7-2-7-9z" fill="url(#front)" />
        <path d="M180 121l60-21v58q0 7-6 9l-54 21z" fill="url(#side)" />
        <path d="M142 109v52l7-2 8 7v-52" fill="#ffbc5d" />
        <path d="M119 100l61 21-18 23-62-24z" fill="#ffb241" stroke="#ffcc70" strokeWidth="1.7" />
        <path d="M240 100l-60 21 18 23 62-24z" fill="#ff9423" stroke="#ffbf54" strokeWidth="1.7" />
        <g className={styles.badge}>
          <circle cx="221" cy="63" r="24" fill="url(#green)" stroke="white" strokeWidth="4" />
          <path d="M211 63l7 7 14-15" fill="none" stroke="white" strokeWidth="5" strokeLinecap="round" />
        </g>
      </g>
    </svg>
  );
}

export function Wallet() {
  return (
    <svg aria-hidden="true" className={styles.art} viewBox="0 0 360 210">
      <defs>
        <linearGradient id="wallet" x2=".4" y2="1">
          <stop stopColor="#36d7a3" />
          <stop offset="1" stopColor="#008565" />
        </linearGradient>
        <linearGradient id="gold" x2=".5" y2="1">
          <stop stopColor="#ffe694" />
          <stop offset="1" stopColor="#ffb320" />
        </linearGradient>
        <radialGradient id="ground">
          <stop stopColor="#07694a" stopOpacity=".28" />
          <stop offset="1" stopColor="#07694a" stopOpacity="0" />
        </radialGradient>
      </defs>
      <ellipse cx="180" cy="188" rx="99" ry="13" fill="url(#ground)" />
      <g className={styles.stars} fill="#0db382">
        <path d="M81 69q10-2 12-15 2 13 12 15-10 2-12 15-2-13-12-15M254 48q8-2 10-12 2 10 10 12-8 2-10 12-2-10-10-12" />
        <circle cx="77" cy="119" r="4" fill="#ffac23" />
        <circle cx="291" cy="97" r="4" fill="#ffac23" />
        <path d="M277 148q9-2 11-13 2 11 11 13-9 2-11 13-2-11-11-13" fill="#ffaf21" />
      </g>
      <g className={styles.parcel}>
        <path d="M104 106Q104 89 118 85L220 61Q237 57 237 76V148H104Z" fill="#034d40" />
        <g className={styles.slip}>
          <rect
            x="127"
            y="60"
            width="111"
            height="63"
            rx="9"
            fill="#7aecba"
            stroke="#fff"
            strokeWidth="3"
            transform="rotate(9 178 72)"
          />
          <circle cx="175" cy="62" r="39" fill="#ed9415" />
          <circle cx="175" cy="59" r="38" fill="url(#gold)" stroke="#fff1a9" strokeWidth="3" />
          <circle cx="175" cy="59" r="30" stroke="#e59512" strokeWidth="2" fill="none" />
          <path
            d="M163 44h24m-24 9h24m-16-9c15 0 15 17 0 17h-7l17 16"
            fill="none"
            stroke="#945009"
            strokeWidth="4.5"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </g>
        <rect x="104" y="94" width="150" height="86" rx="18" fill="url(#wallet)" />
        <path
          d="M118 105h120M118 167h120"
          stroke="#baffdf"
          strokeWidth="1.6"
          strokeDasharray="4 4"
          opacity=".6"
        />
        <rect x="200" y="119" rx="12" width="60" height="36" fill="#005b46" />
        <circle cx="219" cy="137" r="7" fill="#ffdb77" />
        <g className={styles.badge}>
          <circle cx="235" cy="79" r="22" fill="#0ab884" stroke="white" strokeWidth="4" />
          <path
            d="M225 79l7 7 13-14"
            fill="none"
            stroke="white"
            strokeWidth="5"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </g>
      </g>
    </svg>
  );
}
