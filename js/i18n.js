/* Hrubieszów Drive — English / Polish UI strings */
(() => {
  'use strict';
  const HD = (window.HD = window.HD || {});
  const KEY = 'hrubieszow-drive-lang-v1';

  const EN = {
    docTitle: 'Hrubieszów Drive — a tiny city courier game',
    docDesc: 'Drive real streets of Hrubieszów, Poland. A tiny open-world courier game built on OpenStreetMap — pick up, deliver, beat the clock.',
    heroEyebrow: 'HRUBIESZÓW, POLAND <i>·</i> REAL STREETS <i>·</i> OPEN STREET MAP',
    heroCopy: 'A tiny open-world driving game on the real streets of Hrubieszów. Run the courier shift, chase a getaway car as police, or just roam free.',
    btnStart: 'START SHIFT', btnPolice: 'POLICE PURSUIT', btnFree: 'FREE ROAM',
    briefHead: 'SHIFT BRIEF', briefKm: 'km² of real city', briefStreets: 'named streets', briefPlaces: 'delivery spots',
    howPickup: '<strong>Pick up</strong> the parcel at the amber marker.',
    howDrop: '<strong>Deliver</strong> it to the cyan marker for points and extra time.',
    howPolice: '<strong>Police pursuit</strong> chase the getaway car and ram it to end the chase before time runs out.',
    bestShift: 'BEST SHIFT', bestPursuit: 'BEST PURSUIT',
    menuCredit: 'Map data © <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap contributors</a> (ODbL) · Not affiliated with Google Maps',
    controlsRow: `<span class="ctrl"><span class="keys"><kbd>W</kbd><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd></span> drive</span>
        <span class="ctrl"><kbd>SPACE</kbd> handbrake</span>
        <span class="ctrl"><kbd>R</kbd> reset car</span>
        <span class="ctrl"><kbd>H</kbd> respawn at home</span>
        <span class="ctrl"><kbd>B</kbd> set home here</span>
        <span class="ctrl"><kbd>E</kbd> Biscuit the dog</span>
        <span class="ctrl"><kbd>T</kbd> music track</span>
        <span class="ctrl"><kbd>Y</kbd> weather</span>
        <span class="ctrl"><kbd>F</kbd> on foot &amp; shoot</span>
        <span class="ctrl"><kbd>1</kbd>–<kbd>4</kbd> weapons</span>
        <span class="ctrl"><kbd>C</kbd> map orientation</span>
        <span class="ctrl"><kbd>V</kbd> first-person view</span>
        <span class="ctrl"><kbd>-</kbd><kbd>+</kbd> zoom</span>
        <span class="ctrl"><kbd>0</kbd> reset zoom</span>
        <span class="ctrl"><kbd>P</kbd> pause</span>`,
    controlsHint: `<span><kbd>W</kbd><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd> DRIVE</span>
      <span><kbd>SPACE</kbd> HANDBRAKE</span>
      <span><kbd>R</kbd> RESET CAR</span>
      <span><kbd>H</kbd> HOME</span>
      <span><kbd>B</kbd> SET HOME</span>
      <span><kbd>E</kbd> DOG</span>
      <span><kbd>C</kbd> MAP ORIENTATION</span>
      <span><kbd>V</kbd> FPV VIEW</span>
      <span><kbd>-</kbd><kbd>+</kbd> ZOOM · <kbd>0</kbd> RESET</span>
      <span><kbd>P</kbd> PAUSE</span>`,
    offroadWarn: 'OFF ROAD · LOOSE SURFACE', speedUnit: 'KM/H', openStreetMap: 'OPEN STREET MAP',
    pauseBtn: 'PAUSE', pauseTitle: 'PAUSED', btnResume: 'RESUME', btnRestart: 'RESTART', btnQuit: 'QUIT TO MENU',
    btnAgain: 'DRIVE AGAIN', btnPursuitAgain: 'PURSUIT AGAIN', btnRestartShift: 'RESTART SHIFT', btnRestartPursuit: 'RESTART PURSUIT',
    menuBack: 'MENU', overFinalScore: 'FINAL SCORE', overDistance: 'DISTANCE', overTopSpeed: 'TOP SPEED',
    overBestShift: 'BEST SHIFT', overBestPursuit: 'BEST PURSUIT',
    overNewBestShift: 'NEW BEST SHIFT', overNewBestPursuit: 'NEW BEST PURSUIT',
    musicLabel: 'MUSIC', homeLabel: 'HOME', setHomeBtn: 'SET HOME HERE', langLabel: 'LANGUAGE',
    track0: 'Maple Town', track1: 'Dusk Ride', track2: 'Pixel Dash', track3: 'Nocturne',
    track4: 'Waltz in A minor', track5: 'Prelude', track6: 'Mazurka', trackOff: 'Off',
    track0Kind: 'MapleStory-style town loop', track0Info: 'Original · composer & synth: Hrubieszów Drive Studio · 112 BPM · cozy town chiptune loop like MapleStory',
    track1Kind: 'mellow dusk loop', track1Info: 'Original · Hrubieszów Drive Studio · 92 BPM · soft lo-fi evening loop in A minor',
    track2Kind: 'bright chiptune', track2Info: 'Original · Hrubieszów Drive Studio · 132 BPM · upbeat arcade chiptune in G major',
    track3Kind: 'Chopin-style piano', track3Info: 'Original composition · Hrubieszów Drive Studio · 80 BPM · solo piano nocturne in F major, inspired by Chopin',
    track4Kind: 'Chopin-style waltz', track4Info: 'Original composition · Hrubieszów Drive Studio · 96 BPM · 3/4 piano waltz in A minor, inspired by Chopin',
    track5Kind: 'impressionist prelude', track5Info: 'Original composition · Hrubieszów Drive Studio · 72 BPM · rippling solo piano prelude, inspired by Chopin and Satie',
    track6Kind: 'Polish mazurka', track6Info: 'Original composition · Hrubieszów Drive Studio · 108 BPM · 3/4 Polish folk mazurka for solo piano, inspired by Chopin',
    trackOffInfo: 'Music off — engine, city and weather ambience only',
    langSwitch: 'Polski',
    soundOn: 'SOUND ON', soundMuted: 'MUTED',
    titleSoundOn: 'Mute (M)', titleSoundOff: 'Unmute (M)',
    viewTop: 'TOP VIEW', viewFpv: 'FPV VIEW', titleView: 'First-person view (V)',
    camCar: 'CAR UP', camDog: 'DOG UP', camNorth: 'NORTH UP', titleCam: 'Map orientation (C)',
    dogBtn: 'DOG', carBtn: 'CAR', titleDogWalk: 'Take Biscuit for a walk (E)', titleDogBack: 'Get back in the car (E)',
    titlePause: 'Pause (P)',
    touchDrift: 'DRIFT', touchBrake: 'BRAKE', touchGas: 'GAS', steerLeft: 'Steer left', steerRight: 'Steer right',
    modeShift: 'COURIER SHIFT', modePolice: 'POLICE PURSUIT', modeFree: 'FREE ROAM',
    labelScore: 'SCORE', labelDeliveries: 'DELIVERIES', labelRamHits: 'RAM HITS',
    labelShiftLeft: 'SHIFT LEFT', labelPursuitLeft: 'PURSUIT LEFT', labelDistance: 'DISTANCE', labelTopSpeed: 'TOP SPEED',
    tagPickUp: 'PICK UP', tagDropOff: 'DROP OFF', tagSuspect: 'SUSPECT', getawayCar: 'Getaway car', exploreTown: 'Explore Hrubieszów',
    toastShiftStarted: '<strong>SHIFT STARTED</strong><span>Pick up the parcel — the clock is running.</span>',
    toastPursuitStarted: '<strong>PURSUIT STARTED</strong><span>Ram the getaway car to end the chase.</span>',
    toastFreeRoam: '<strong>FREE ROAM</strong><span>No clock. No parcels. Just drive.</span>',
    kickerPursuitHold: 'PURSUIT ON HOLD', copyPursuitHold: 'The chase is paused. The suspect will wait.',
    kickerBreath: 'TAKE A BREATH',
    copyShiftPaused: 'The clock is stopped. Hrubieszów will wait.',
    copyFreePaused: 'Free roam is on hold. The streets will wait.',
    overTimeUp: "TIME'S UP", overShiftOver: 'SHIFT OVER',
    overPursuitComplete: 'PURSUIT COMPLETE', overSuspectCaught: 'SUSPECT CAUGHT', overSuspectEscaped: 'SUSPECT ESCAPED',
    overTimeLeft: 'TIME LEFT',
    bestShiftFmt: '{score} pts · {drops} drops', bestPursuitFmt: '{score} pts · {time} left',
    offRoad: 'Off-road · Hrubieszów', grassGardens: 'Grass & gardens · Hrubieszów', onMission: 'On a mission · Hrubieszów',
    kmDriven: 'KM DRIVEN', odoFmt: '{km} KM DRIVEN',
    nowOn: 'NOW ON · {name}', passingLandmark: 'PASSING · {name}',
    zoomTitle: 'ZOOM', zoomWhole: 'WHOLE TOWN',
    toastEdgeTitle: 'EDGE OF TOWN', toastEdgeSub: 'Turn back into Hrubieszów',
    toastFirstPerson: '<strong>FIRST-PERSON VIEW</strong><span>{cam} — press <b>V</b> for top-down</span>',
    toastTopDown: '<strong>TOP-DOWN VIEW</strong><span>Map camera — press <b>V</b> for first person</span>',
    camDriver: 'Driver camera', camDog: "Biscuit's-eye camera",
    toastParcel: '<strong>PARCEL COLLECTED</strong><span>Deliver to <b>{name}</b></span>',
    toastDelivered: '<strong>DELIVERED</strong><span class="pts">+{pts} pts</span><span class="time">+{time}s</span><span>· {name}</span>',
    toastRam: '<strong>RAM!</strong><span>Suspect integrity <b>{hp}%</b></span>',
    toastHomeTitle: 'HOME',
    toastHomeDog: 'Biscuit is home at {label}',
    toastHomeCar: '{label} — respawned home',
    toastHomeSetTitle: 'HOME SET',
    toastHomeSetSub: '{label} — press H to respawn here',
    toastBackCarTitle: 'BACK IN THE CAR', toastBackCarSub: 'Biscuit hops in — press E to walk again',
    toastBackBumperTitle: 'BACK TO THE CAR', toastBackBumperSub: 'Biscuit trots back to the bumper',
    toastResetRoadTitle: 'BACK ON THE ROAD',
    toastDogOffTitle: 'BISCUIT OFF THE LEASH', toastDogOffSub: 'Cavalier King Charles Spaniel — run anywhere, E back in the car',
    customSpot: 'Custom spot · Hrubieszów',
    // Biscuit distractions
    dSquirrelTitle: 'SQUIRREL!', dSquirrelToast: 'Squirrel! Must chase. Official business.', dSquirrelBubble: 'SQUIRREL!',
    dCatTitle: 'CAT!', dCatToast: 'A cat! Biscuit would like to say hello. Loudly.', dCatBubble: 'CAT!',
    dPigeonTitle: 'PIGEON!', dPigeonToast: 'A pigeon! Feathers! Must investigate.', dPigeonBubble: 'PIGEON!',
    dButterflyTitle: 'BUTTERFLY!', dButterflyToast: 'Fascinating. Absolutely fascinating.', dButterflyBubble: 'BUTTERFLY!',
    dFriendTitle: 'NEW FRIEND!', dFriendToast: 'Another dog! Play bow activated.', dFriendBubble: 'NEW FRIEND!',
    dSomethingTitle: 'SOMETHING!', dSomethingToast: 'Something moved!', dSomethingBubble: 'SOMETHING!',
    dSmellTitle: "WHAT'S THAT SMELL?", dSmellToast: 'Biscuit has locked on to a very good spot', dSmellBubble: 'SMELLS GOOD!',
    dSniffBubble: 'SNIFF SNIFF!', dTailTitle: 'CHASING HIS TAIL', dTailToast: 'Almost got it. Almost.', dTailBubble: 'CHASING TAIL!',
    dZoomTitle: 'ZOOMIES!', dZoomToast: 'Hold on to the leash', dZoomBubble: 'ZOOMIES!',
    dStay: 'Biscuit, stay!', dDizzy: 'Dizzy. Worth it.', dSmellEnd: '10/10 smell. Would sniff again.',
    dFriendMade: 'Biscuit made a new friend!', dFlutter: '{what} fluttered away. Biscuit is delighted.', dGotAway: '{what} got away! Biscuit is fine.',
    toastBall: 'Biscuit',
    trackToast: 'MUSIC · {name}',
    toastLangSet: 'LANGUAGE · {name}',
    toastSetHomeOff: 'HOME SET',
    weatherTitle: 'WEATHER', weatherRain: 'Rain settling in', weatherClear: 'Skies clearing', weatherSnow: 'Snow settling in',
    humanBtn: 'SHOOT', titleHumanOn: 'Go on foot & shoot (F)', titleHumanOff: 'Back in the car (F)',
    btnShoot: 'WALK & SHOOT', actorLabel: 'MODE', optCar: 'Drive (car)', optFoot: 'On foot · walk & shoot', optDog: 'Biscuit (dog)',
    toastFootHintTitle: 'SHOOTING IS ON FOOT', toastFootHintSub: 'Press F or the SHOOT button to step out — Space in the car is the handbrake',
    gearFoot: 'FOOT', onFoot: 'On foot · Hrubieszów',
    wpnPistol: 'Pistol', wpnRifle: 'Rifle', wpnMg: 'Machine gun', wpnRpg: 'RPG', wpnSelected: 'WEAPON · {name}',
    weaponHint: 'Click / Space fires · 1–4 or wheel switches · F back in the car',
    touchFire: 'FIRE',
    toastFootTitle: 'ON FOOT', toastFootSub: 'WASD moves, mouse aims, click / Space fires — F to get back in the car',
    toastCarTitle: 'BACK IN THE CAR', toastCarSub: 'Press F to step out on foot',
    camFoot: 'On-foot camera',
    bootError: 'Could not start Hrubieszów Drive: {err}',
  };

  const PL = {
    docTitle: 'Hrubieszów Drive — mała miejska gra kurierska',
    docDesc: 'Jedź prawdziwymi ulicami Hrubieszowa. Mała gra z otwartym światem na OpenStreetMap — odbieraj, dostarczaj, walcz z czasem.',
    heroEyebrow: 'HRUBIESZÓW, POLSKA <i>·</i> PRAWDZIWE ULICE <i>·</i> OPENSTREETMAP',
    heroCopy: 'Mała gra z otwartym światem na prawdziwych ulicach Hrubieszowa. Pracuj jako kurier, ścigaj samochód uciekinierów jako policja albo po prostu zwiedzaj miasto.',
    btnStart: 'ZACZNIJ ZMIANĘ', btnPolice: 'POŚCIG POLICYJNY', btnFree: 'SWOBODNA JAZDA',
    briefHead: 'OPIS ZMIANY', briefKm: 'km² prawdziwego miasta', briefStreets: 'nazwanych ulic', briefPlaces: 'miejsc dostaw',
    howPickup: '<strong>Odbierz</strong> paczkę w bursztynowym znaczniku.',
    howDrop: '<strong>Dostarcz</strong> ją do turkusowego znacznika, aby zdobyć punkty i dodatkowy czas.',
    howPolice: '<strong>Pościg policyjny</strong> ścigaj samochód uciekinierów i taranuj go, zanim skończy się czas.',
    bestShift: 'NAJLEPSZA ZMIANA', bestPursuit: 'NAJLEPSZY POŚCIG',
    menuCredit: 'Dane mapy © <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap contributors</a> (ODbL) · Brak powiązań z Google Maps',
    controlsRow: `<span class="ctrl"><span class="keys"><kbd>W</kbd><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd></span> jedź</span>
        <span class="ctrl"><kbd>SPACE</kbd> hamulec ręczny</span>
        <span class="ctrl"><kbd>R</kbd> reset auta</span>
        <span class="ctrl"><kbd>H</kbd> wróć do domu</span>
        <span class="ctrl"><kbd>B</kbd> ustaw tu dom</span>
        <span class="ctrl"><kbd>E</kbd> Biscuit pies</span>
        <span class="ctrl"><kbd>T</kbd> utwór muzyczny</span>
        <span class="ctrl"><kbd>Y</kbd> pogoda</span>
        <span class="ctrl"><kbd>F</kbd> pieszo i strzelanie</span>
        <span class="ctrl"><kbd>1</kbd>–<kbd>4</kbd> broń</span>
        <span class="ctrl"><kbd>C</kbd> orientacja mapy</span>
        <span class="ctrl"><kbd>V</kbd> widok pierwszej osoby</span>
        <span class="ctrl"><kbd>-</kbd><kbd>+</kbd> zoom</span>
        <span class="ctrl"><kbd>0</kbd> reset zoomu</span>
        <span class="ctrl"><kbd>P</kbd> pauza</span>`,
    controlsHint: `<span><kbd>W</kbd><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd> JEDŹ</span>
      <span><kbd>SPACE</kbd> HAMULEC RĘCZNY</span>
      <span><kbd>R</kbd> RESET AUTA</span>
      <span><kbd>H</kbd> DOM</span>
      <span><kbd>B</kbd> USTAW DOM</span>
      <span><kbd>E</kbd> PIES</span>
      <span><kbd>C</kbd> ORIENTACJA MAPY</span>
      <span><kbd>V</kbd> WIDOK FPV</span>
      <span><kbd>-</kbd><kbd>+</kbd> ZOOM · <kbd>0</kbd> RESET</span>
      <span><kbd>P</kbd> PAUZA</span>`,
    offroadWarn: 'TEREN · LUŹNA NAWIERZCHNIA', speedUnit: 'KM/H', openStreetMap: 'OPENSTREETMAP',
    pauseBtn: 'PAUZA', pauseTitle: 'PAUZA', btnResume: 'WZNÓW', btnRestart: 'OD NOWA', btnQuit: 'WRÓĆ DO MENU',
    btnAgain: 'JEDŹ ZNÓW', btnPursuitAgain: 'ŚCIGAJ ZNÓW', btnRestartShift: 'OD NOWA ZMIANA', btnRestartPursuit: 'OD NOWA POŚCIG',
    menuBack: 'MENU', overFinalScore: 'WYNIK KOŃCOWY', overDistance: 'DYSTANS', overTopSpeed: 'NAJWIĘKSZA PRĘDKOŚĆ',
    overBestShift: 'NAJLEPSZA ZMIANA', overBestPursuit: 'NAJLEPSZY POŚCIG',
    overNewBestShift: 'NOWY REKORD ZMIANY', overNewBestPursuit: 'NOWY REKORD POŚCIGU',
    musicLabel: 'MUZYKA', homeLabel: 'DOM', setHomeBtn: 'USTAW TU DOM', langLabel: 'JĘZYK',
    track0: 'Miasteczko Maple', track1: 'Zmierzch', track2: 'Pixelowy pęd', track3: 'Nokturn',
    track4: 'Walc a-moll', track5: 'Preludium', track6: 'Mazurek', trackOff: 'Wyłączona',
    track0Kind: 'miejski motyw à la MapleStory', track0Info: 'Utwór oryginalny · kompozycja i synteza: Hrubieszów Drive Studio · 112 BPM · ciepła miejska pętla chiptune w stylu MapleStory',
    track1Kind: 'zmierzchowy lo-fi', track1Info: 'Utwór oryginalny · Hrubieszów Drive Studio · 92 BPM · miękka wieczorna pętla lo-fi w a-moll',
    track2Kind: 'wesoły chiptune', track2Info: 'Utwór oryginalny · Hrubieszów Drive Studio · 132 BPM · energiczny chiptune arcade w G-dur',
    track3Kind: 'pianino à la Chopin', track3Info: 'Kompozycja oryginalna · Hrubieszów Drive Studio · 80 BPM · nokturn fortepianowy w F-dur, inspirowany Chopinem',
    track4Kind: 'walc à la Chopin', track4Info: 'Kompozycja oryginalna · Hrubieszów Drive Studio · 96 BPM · walc fortepianowy 3/4 w a-moll, inspirowany Chopinem',
    track5Kind: 'preludium impresjonistyczne', track5Info: 'Kompozycja oryginalna · Hrubieszów Drive Studio · 72 BPM · falujące preludium fortepianowe, inspirowane Chopinem i Satie',
    track6Kind: 'mazurek polski', track6Info: 'Kompozycja oryginalna · Hrubieszów Drive Studio · 108 BPM · polski mazurek 3/4 na fortepian solo, inspirowany mazurkami Chopina',
    trackOffInfo: 'Muzyka wyłączona — tylko silnik, miasto i pogoda',
    langSwitch: 'English',
    soundOn: 'DŹWIĘK WŁ.', soundMuted: 'WYCISZONE',
    titleSoundOn: 'Wycisz (M)', titleSoundOff: 'Włącz dźwięk (M)',
    viewTop: 'WIDOK Z GÓRY', viewFpv: 'WIDOK FPV', titleView: 'Widok pierwszej osoby (V)',
    camCar: 'AUTO GÓRĄ', camDog: 'PIES GÓRĄ', camNorth: 'PÓŁNOC GÓRĄ', titleCam: 'Orientacja mapy (C)',
    dogBtn: 'PIES', carBtn: 'AUTO', titleDogWalk: 'Zabierz Biscuita na spacer (E)', titleDogBack: 'Wróć do auta (E)',
    titlePause: 'Pauza (P)',
    touchDrift: 'DRIFT', touchBrake: 'HAMULEC', touchGas: 'GAZ', steerLeft: 'Skręć w lewo', steerRight: 'Skręć w prawo',
    modeShift: 'ZMIANA KURIERA', modePolice: 'POŚCIG POLICYJNY', modeFree: 'SWOBODNA JAZDA',
    labelScore: 'WYNIK', labelDeliveries: 'DOSTAWY', labelRamHits: 'TARANIA',
    labelShiftLeft: 'CZAS ZMIANY', labelPursuitLeft: 'CZAS POŚCIGU', labelDistance: 'DYSTANS', labelTopSpeed: 'NAJWIĘKSZA PRĘDKOŚĆ',
    tagPickUp: 'ODBIÓR', tagDropOff: 'DOSTAWA', tagSuspect: 'PODEJRZANY', getawayCar: 'Auto ucieczki', exploreTown: 'Zwiedzaj Hrubieszów',
    toastShiftStarted: '<strong>ZMIANA ROZPOCZĘTA</strong><span>Odbierz paczkę — czas leci.</span>',
    toastPursuitStarted: '<strong>POŚCIG ROZPOCZĘTY</strong><span>Taranuj auto ucieczki, aby zakończyć pościg.</span>',
    toastFreeRoam: '<strong>SWOBODNA JAZDA</strong><span>Bez zegara. Bez paczek. Po prostu jedź.</span>',
    kickerPursuitHold: 'POŚCIG WSTRZYMANY', copyPursuitHold: 'Pościg wstrzymany. Uciekinier poczeka.',
    kickerBreath: 'ODDECH',
    copyShiftPaused: 'Zegar zatrzymany. Hrubieszów poczeka.',
    copyFreePaused: 'Swobodna jazda wstrzymana. Ulice poczekają.',
    overTimeUp: 'KONIEC CZASU', overShiftOver: 'KONIEC ZMIANY',
    overPursuitComplete: 'POŚCIG ZAKOŃCZONY', overSuspectCaught: 'UCIEKINIER ZŁAPANY', overSuspectEscaped: 'UCIEKINIER UCIEKŁ',
    overTimeLeft: 'POZOSTAŁY CZAS',
    bestShiftFmt: '{score} pkt · {drops} dost.', bestPursuitFmt: '{score} pkt · zostało {time}',
    offRoad: 'Poza drogą · Hrubieszów', grassGardens: 'Trawa i ogrody · Hrubieszów', onMission: 'Na misji · Hrubieszów',
    kmDriven: 'KM PRZEJECHANE', odoFmt: '{km} KM PRZEJECHANE',
    nowOn: 'TERAZ · {name}', passingLandmark: 'MIJASZ · {name}',
    zoomTitle: 'ZOOM', zoomWhole: 'CAŁE MIASTO',
    toastEdgeTitle: 'KONIEC MIASTA', toastEdgeSub: 'Wróć do Hrubieszowa',
    toastFirstPerson: '<strong>WIDOK PIERWSZEJ OSOBY</strong><span>{cam} — naciśnij <b>V</b>, aby zobaczyć z góry</span>',
    toastTopDown: '<strong>WIDOK Z GÓRY</strong><span>Kamera mapy — naciśnij <b>V</b>, aby wejść w widok pierwszej osoby</span>',
    camDriver: 'Kamera kierowcy', camDog: 'Kamera oka Biscuita',
    toastParcel: '<strong>PACZKA ODEBRANA</strong><span>Dostarcz do <b>{name}</b></span>',
    toastDelivered: '<strong>DOSTARCZONO</strong><span class="pts">+{pts} pkt</span><span class="time">+{time}s</span><span>· {name}</span>',
    toastRam: '<strong>TARAN!</strong><span>Stan uciekiniera <b>{hp}%</b></span>',
    toastHomeTitle: 'DOM',
    toastHomeDog: 'Biscuit jest w domu: {label}',
    toastHomeCar: '{label} — jesteś w domu',
    toastHomeSetTitle: 'DOM USTAWIONY',
    toastHomeSetSub: '{label} — naciśnij H, aby tu wrócić',
    toastBackCarTitle: 'Z POWROTEM W AUCIE', toastBackCarSub: 'Biscuit wskakuje — naciśnij E, aby znów pobiegać',
    toastBackBumperTitle: 'Z POWROTEM DO AUTA', toastBackBumperSub: 'Biscuit wraca pod zderzak',
    toastResetRoadTitle: 'Z POWROTEM NA DROGĘ',
    toastDogOffTitle: 'BISCUIT BEZ SMYCZY', toastDogOffSub: 'Cavalier King Charles Spaniel — biegaj gdzie chcesz, E wraca do auta',
    customSpot: 'Własne miejsce · Hrubieszów',
    dSquirrelTitle: 'WIEWIÓRKA!', dSquirrelToast: 'Wiewiórka! Trzeba gonić. Sprawa urzędowa.', dSquirrelBubble: 'WIEWIÓRKA!',
    dCatTitle: 'KOT!', dCatToast: 'Kot! Biscuit chce się przywitać. Głośno.', dCatBubble: 'KOT!',
    dPigeonTitle: 'GOŁĄB!', dPigeonToast: 'Gołąb! Piórka! Trzeba sprawdzić.', dPigeonBubble: 'GOŁĄB!',
    dButterflyTitle: 'MOTYL!', dButterflyToast: 'Fascynujące. Absolutnie fascynujące.', dButterflyBubble: 'MOTYL!',
    dFriendTitle: 'NOWY PRZYJACIEL!', dFriendToast: 'Inny pies! Aktywowano ukłon do zabawy.', dFriendBubble: 'NOWY PRZYJACIEL!',
    dSomethingTitle: 'COŚ TAM!', dSomethingToast: 'Coś się rusza!', dSomethingBubble: 'COŚ TAM!',
    dSmellTitle: 'CO TO ZA ZAPACH?', dSmellToast: 'Biscuit namierzył bardzo dobre miejsce', dSmellBubble: 'ŁADNIE PACHNIE!',
    dSniffBubble: 'WĄCH WĄCH!', dTailTitle: 'GONI WŁASNY OGON', dTailToast: 'Prawie złapał. Prawie.', dTailBubble: 'GONI OGON!',
    dZoomTitle: 'ZOOMIES!', dZoomToast: 'Trzymaj mocno smycz', dZoomBubble: 'ZOOMIES!',
    dStay: 'Biscuit, zostaw!', dDizzy: 'Kręci się w głowie. Warto było.', dSmellEnd: 'Zapach 10/10. Wąchałby jeszcze raz.',
    dFriendMade: 'Biscuit znalazł nowego przyjaciela!', dFlutter: '{what} odfrunął. Biscuit zachwycony.', dGotAway: '{what} uciekł! Biscuitowi nic nie jest.',
    toastBall: 'Biscuit',
    trackToast: 'MUZYKA · {name}',
    toastLangSet: 'JĘZYK · {name}',
    toastSetHomeOff: 'DOM USTAWIONY',
    weatherTitle: 'POGODA', weatherRain: 'Zaczyna padać', weatherClear: 'Przejaśnia się', weatherSnow: 'Zaczyna sypać śnieg',
    humanBtn: 'PIESZO', titleHumanOn: 'Wyjdź na piechotę i strzelaj (F)', titleHumanOff: 'Wróć do auta (F)',
    btnShoot: 'PIESZO I STRZAŁ', actorLabel: 'TRYB', optCar: 'Jazda autem', optFoot: 'Pieszo · ruch i strzelanie', optDog: 'Biscuit (pies)',
    toastFootHintTitle: 'STRZELANIE NA PIESZO', toastFootHintSub: 'Naciśnij F lub PIESZO, aby wysiąść — Space w aucie to hamulec ręczny',
    gearFoot: 'PIESZO', onFoot: 'Pieszo · Hrubieszów',
    wpnPistol: 'Pistolet', wpnRifle: 'Karabin', wpnMg: 'Karabin maszynowy', wpnRpg: 'RPG', wpnSelected: 'BROŃ · {name}',
    weaponHint: 'Klik / Spacja strzela · 1–4 lub kółko zmienia broń · F wraca do auta',
    touchFire: 'OGIEŃ',
    toastFootTitle: 'PIESZO', toastFootSub: 'WASD ruch, mysz celuje, klik / Spacja strzela — F wraca do auta',
    toastCarTitle: 'Z POWROTEM W AUCIE', toastCarSub: 'Naciśnij F, aby wyjść na piechotę',
    camFoot: 'Kamera piesza',
    bootError: 'Nie udało się uruchomić Hrubieszów Drive: {err}',
  };

  const DICT = { en: EN, pl: PL };

  const i18n = {
    lang: 'en',
    onChange: null,
    init() {
      try {
        const saved = localStorage.getItem(KEY);
        if (saved === 'pl' || saved === 'en') this.lang = saved;
      } catch (_) { /* ignore */ }
      this.applyStatic();
      return this.lang;
    },
    t(key, vars) {
      const dict = DICT[this.lang] || EN;
      let s = dict[key];
      if (s === undefined) s = EN[key];
      if (s === undefined) return key;
      if (vars) {
        for (const k of Object.keys(vars)) s = s.split(`{${k}}`).join(String(vars[k]));
      }
      return s;
    },
    setLang(lang) {
      lang = lang === 'pl' ? 'pl' : 'en';
      if (lang === this.lang) return lang;
      this.lang = lang;
      try { localStorage.setItem(KEY, lang); } catch (_) { /* ignore */ }
      this.applyStatic();
      if (this.onChange) this.onChange(lang);
      return lang;
    },
    toggle() {
      return this.setLang(this.lang === 'pl' ? 'en' : 'pl');
    },
    applyStatic(root) {
      const scope = root || document;
      document.documentElement.lang = this.lang;
      document.title = this.t('docTitle');
      const desc = document.querySelector('meta[name="description"]');
      if (desc) desc.setAttribute('content', this.t('docDesc'));
      scope.querySelectorAll('[data-i18n]').forEach((n) => { n.textContent = this.t(n.dataset.i18n); });
      scope.querySelectorAll('[data-i18n-html]').forEach((n) => { n.innerHTML = this.t(n.dataset.i18nHtml); });
      scope.querySelectorAll('[data-i18n-title]').forEach((n) => { n.setAttribute('title', this.t(n.dataset.i18nTitle)); });
      scope.querySelectorAll('[data-i18n-aria]').forEach((n) => { n.setAttribute('aria-label', this.t(n.dataset.i18nAria)); });
    },
  };

  HD.i18n = i18n;
})();
