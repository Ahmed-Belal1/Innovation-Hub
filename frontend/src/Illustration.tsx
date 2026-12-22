/** Small technical diagrams for the three fictional challenge briefs. */
function Meter() {
  return <g strokeLinejoin="round" strokeWidth="1.45">
    <path fill="var(--shade)" d="m0 0 19-10 67 33v92l-19 10-67-34z"/>
    <path fill="#fff" d="m0 0 19-10 67 33-19 10z"/>
    <g transform="skewY(26)">
      <rect x="0" width="67" height="92" rx="4" fill="#fff"/>
      <path fill="var(--tint)" d="M5 5h57v54H5z"/>
      <rect x="10" y="12" width="47" height="19" rx="2" fill="#fff"/>
      <path strokeWidth="1" d="M13 37h20m-20 4h12m-12 4h6M0 64h67m-51 8h34"/>
      <path strokeWidth="2.4" d="M15 19v6m4-8v8m4-4v4m5-8v8m4-6v6m4-4v4m5-8v8m4-6v6m5-8v8"/>
      <circle cx="47" cy="46" r="7" fill="#fff"/>
      <circle cx="47" cy="46" r="3" fill="var(--ink)"/>
      <circle cx="13" cy="52" r="2" fill="var(--ink)"/>
      <path d="M12 83h5m7 0h5m7 0h5m7 0h5" strokeWidth="3"/>
    </g>
    <path d="m72 39 9-5m-9 10 9-5m-9 10 9-5m-9 10 9-5" opacity=".7"/>
  </g>
}

function Carton() {
  return <g strokeLinejoin="round" strokeWidth="1.5">
    <path fill="var(--shade)" d="M110 84 172 115v64l-62-31z"/>
    <path fill="white" d="m172 115 67-33v64l-67 33z"/>
    <path fill="var(--tint)" d="m110 84 67-33 62 31-67 33z"/>
    <path fill="white" d="m110 84 67-33-20-18-67 33zm67-33 62 31 22-18-62-31z"/>
    <g transform="translate(148 19) scale(.86)"><Meter /></g>
    <path fill="white" d="M110 84 172 115v64l-62-31z"/>
    <path fill="var(--tint)" d="m110 84 62 31-21 16-62-31zm62 31 67-33 25 14-67 33z"/>
    <path d="m118 140 20 10m-20-5 10 5m87-8 14-7m-11-1v-10m-3 5 3-5 3 2m5 4v-10m-3 5 3-5 3 2"/>
    <g transform="translate(182 140) skewY(-26)" fill="var(--ink)" stroke="none">
      {[0,3,7,9,13,16,20,23,25].map((x,i) => <rect key={x} x={x} width={i%3 === 1? 2.5:1.2} height="20" />)}
    </g>
    <path d="m207 142 67 0 16-16" strokeDasharray="3 3"/>
    <g transform="translate(291 113)" fill="white">
      <circle r="18"/><path strokeWidth="3" d="m-8 0 6 6L9-6"/>
    </g>
  </g>
}

function Water() {
  return <g transform="translate(8 -5)" strokeWidth="1.8">
    <g transform="translate(118 51) scale(1.04)"><Meter /></g>
    <path fill="white" d="M243 38c-8 19-30 38-30 57a30 30 0 0 0 60 0c0-19-22-38-30-57Z"/>
    <path fill="none" d="M224 94q1 18 19 20m-31 24q13-6 26 0t26 0 26 0m-78 10q13-6 26 0t26 0 26 0"/>
  </g>
}

function Field() {
  return <g strokeWidth="1.7">
    <g transform="translate(101 48) scale(.95)"><Meter /></g>
    <g transform="translate(206 75) skewY(-24)">
      <rect width="60" height="98" rx="6" fill="var(--shade)"/>
      <rect x="5" y="10" width="50" height="75" rx="2" fill="#fff"/>
      <path strokeWidth="2.5" d="M12 26l3 3 6-7m5 4h20m-34 17 3 3 6-7m5 4h20m-34 17 3 3 6-7m5 4h20m-20 31h8"/>
    </g>
  </g>
}

export function Illustration({ id }: { id: number }) {
  return <svg viewBox="0 0 360 192" aria-hidden="true" className={'drawing tone-' + id}
              fill="none" stroke="var(--ink)" strokeLinecap="round">
    <defs>
      <pattern id="points" width="12" height="12" patternUnits="userSpaceOnUse">
        <circle cx="6" cy="6" r=".75" fill="var(--ink)" stroke="none" opacity=".15"/>
      </pattern>
    </defs>
    <rect width="360" height="192" fill="url(#points)" stroke="none"/>
    <g opacity=".34">
      <path d="m-12 115 75 37 61-30 98 49 130-65 32 16m-406 17 75 37 71-35m104 46 135-68"/>
      <path strokeDasharray="4 5" d="m56 93 61-30m116-9 69-34M51 53l80 40"/>
      <circle cx="63" cy="152" r="4" fill="white"/><circle cx="302" cy="20" r="4" fill="white"/>
    </g>
    {id === 1 ? <Carton/> : id === 2 ? <Water/> : <Field/>}
  </svg>
}
