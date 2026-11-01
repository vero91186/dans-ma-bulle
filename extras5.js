/* ---------- Extras 5 : recherche par ambiance, livre au hasard, étiquettes automatiques ---------- */
const back5 = `<button class="ghost" data-back5 style="flex:0;white-space:nowrap">← Retour</button>`;
const wireBack5 = () => { const b = view.querySelector('[data-back5]'); if (b) b.onclick = () => { tab = 'plus'; render(); }; };
const own5 = () => state.books.filter(b => b.status !== 'wish' && !isHidden(b));
const bk5 = b => skey(b);

/* Ambiances : mots-clés (voisins inclus) ou critère de taille */
const MOODS = {
  sombre: { l: '🌑 Sombre', w: ['horreur', 'zombie', 'vampire', 'demon', 'apocalypse', 'tueur', 'meurtre', 'cauchemar', 'macabre', 'angoisse', 'thriller', 'noir', 'dystopie', 'gore', 'survie'] },
  drole: { l: '😄 Drôle', w: ['humour', 'comedie', 'parodie', 'gag', 'absurde', 'burlesque', 'humoristique'] },
  detente: { l: '☕ Détente', w: ['tranche de vie', 'cuisine', 'animal', 'chat', 'cafe', 'quotidien', 'iyashikei', 'conte', 'jardin', 'cosy'] },
  frissons: { l: '😱 Frissons', w: ['horreur', 'fantome', 'hante', 'epouvante', 'terreur', 'paranormal', 'monstre', 'surnaturel'] },
  aventure: { l: '🧭 Aventure', w: ['aventure', 'exploration', 'pirate', 'voyage', 'quete', 'expedition', 'tresor', 'survie'] },
  enquete: { l: '🔍 Enquête', w: ['detective', 'enquete', 'polar', 'mystere', 'meurtre', 'criminel', 'policier', 'espion'] },
  romance: { l: '💕 Romance', w: ['romance', 'amour', 'romantique', 'couple', 'mariage', 'sentimental'] },
  fantasy: { l: '🐉 Fantasy', w: ['fantasy', 'fantastique', 'magie', 'sorcier', 'dragon', 'elfe', 'royaume', 'isekai', 'legende'] },
  sf: { l: '🚀 Science-fiction', w: ['science fiction', 'espace', 'robot', 'futur', 'cyberpunk', 'alien', 'galaxie', 'vaisseau'] },
  histoire: { l: '🏛 Historique', w: ['historique', 'moyen age', 'guerre', 'samourai', 'viking', 'antiquite', 'revolution', 'resistance'] },
  court: { l: '⚡ Court', f: b => b.pages && b.pages <= 180 },
  long: { l: '📚 Long', f: b => b.pages && b.pages >= 400 }
};
const moodOk = (m, b) => m.f ? m.f(b) : m.w.some(w => kwMatch(bk5(b), norm(w)));
let amSel = new Set(), amStat = 'toread', amKind = 'all', amN = 40;
const filt5 = () => own5().filter(b => (amStat === 'all' || (amStat === 'toread' ? b.status === 'toread' : b.status === amStat)) && (amKind === 'all' || b.kind === amKind) && [...amSel].every(k => moodOk(MOODS[k], b)));
const statBtns = () => `<div class="filters">${[['toread', 'À lire'], ['all', 'Tous'], ['read', 'Lus']].map(([k, l]) => `<button class="ghost ${amStat === k ? 'on' : ''}" data-ast="${k}">${l}</button>`).join('')}</div><div class="filters"><button class="ghost ${amKind === 'all' ? 'on' : ''}" data-akd="all">Tous types</button>${Object.entries(KINDS).map(([k, l]) => `<button class="ghost ${amKind === k ? 'on' : ''}" data-akd="${k}">${l}</button>`).join('')}</div>`;
const wireFilt5 = redo => { view.querySelectorAll('[data-ast]').forEach(x => x.onclick = () => { amStat = x.dataset.ast; amN = 40; redo(); }); view.querySelectorAll('[data-akd]').forEach(x => x.onclick = () => { amKind = x.dataset.akd; amN = 40; redo(); }); view.querySelectorAll('[data-mood]').forEach(x => x.onclick = () => { const k = x.dataset.mood; amSel.has(k) ? amSel.delete(k) : amSel.add(k); amN = 40; redo(); }); };
const moodBtns = () => `<div class="filters">${Object.entries(MOODS).map(([k, m]) => `<button class="ghost ${amSel.has(k) ? 'on' : ''}" data-mood="${k}">${m.l}</button>`).join('')}</div>`;

function vAmbiance() {
  const list = filt5().sort((a, b) => (seriesById(a.seriesId)?.name || a.title).localeCompare(seriesById(b.seriesId)?.name || b.title, 'fr') || (a.tome || 0) - (b.tome || 0));
  view.innerHTML = `<div class="row">${back5}<h2 style="flex:3;margin:0;text-align:center">🎭 Par ambiance</h2></div>
    <p class="mut">Combine plusieurs ambiances : le livre doit correspondre à toutes. Les ambiances viennent des résumés, étiquettes et titres ; « court » et « long » du nombre de pages.</p>${moodBtns()}${statBtns()}
    <h2>${list.length} livre(s)</h2><div class="wrapgrid" style="grid-template-columns:repeat(auto-fill,minmax(96px,1fr));gap:10px">${list.slice(0, amN).map(b => { const c = coverOf(b); return `<div data-b5="${b.id}" style="cursor:pointer"><div class="wcv" style="${c ? `background-image:url('${esc(c)}')` : ''}">${c ? '' : esc(b.title)}</div><div style="font-size:.76rem;margin-top:3px">${esc((b.title || '').slice(0, 30))}</div></div>`; }).join('')}</div>
    ${list.length > amN ? `<button class="ghost" id="am-more" style="margin-top:10px">Voir plus (${list.length - amN})</button>` : ''}`;
  wireBack5(); wireFilt5(vAmbiance); if ($('#am-more')) $('#am-more').onclick = () => { amN += 60; vAmbiance(); };
  view.querySelectorAll('[data-b5]').forEach(c => c.onclick = () => editBook(state.books.find(b => b.id === c.dataset.b5)));
}

/* Livre au hasard */
let hzId = '';
function vHasard(again) {
  const list = filt5(); let b = list.find(x => x.id === hzId);
  if (again || !b) { b = list[Math.floor(Math.random() * list.length)]; hzId = b ? b.id : ''; }
  const s = b && seriesById(b.seriesId), c = b && coverOf(b);
  view.innerHTML = `<div class="row">${back5}<h2 style="flex:3;margin:0;text-align:center">🎲 Surprends-moi</h2></div>${moodBtns()}${statBtns()}
    ${b ? `<div class="card" style="display:flex;gap:14px;margin-top:12px">${c ? `<img src="${esc(c)}" alt="" style="width:110px;height:160px;object-fit:cover;border-radius:8px;flex:0 0 auto">` : ''}<div><div class="htitle">${esc(b.title)}</div><div class="mut">${esc(authorsText(b))}${s ? ' · ' + esc(s.name) + (b.tome ? ' T' + b.tome : '') : ''}</div><div class="mut">${[KINDS[b.kind], b.pages ? b.pages + ' p.' : '', (b.pubdate || '').slice(0, 4)].filter(Boolean).join(' · ')}</div><p style="font-size:.88rem;max-height:9.5em;overflow:auto">${esc((b.summary || 'Pas de résumé.').slice(0, 600))}</p></div></div>
    <div class="row"><button class="primary" id="hz-go">🎲 Un autre</button><button class="ghost" id="hz-start">Je le commence</button><button class="ghost" id="hz-open">Ouvrir la fiche</button></div><p class="mut">${list.length} livre(s) possible(s) avec ces filtres.</p>` : '<p class="mut" style="margin-top:12px">Aucun livre ne correspond à ces filtres.</p>'}`;
  wireBack5(); wireFilt5(() => vHasard(true));
  if (b) { $('#hz-go').onclick = () => vHasard(true); $('#hz-open').onclick = () => editBook(b); $('#hz-start').onclick = () => { b.status = 'reading'; b.startDate = b.startDate || new Date().toISOString().slice(0, 10); save(); toast('Bonne lecture ! 📖'); tab = 'home'; render(); }; }
}

/* Étiquettes automatiques */
const THEMES = {
  Zombie: ['zombie', 'zombi', 'mort vivant', 'morts vivants', 'undead', 'walking dead', 'infectes', 'goule'], Vampire: ['vampire', 'dracula', 'nosferatu', 'suceur de sang'], Fantôme: ['fantome', 'spectre', 'revenant', 'hante', 'ghost', 'poltergeist', 'yokai', 'yurei'], Sorcellerie: ['sorcier', 'sorciere', 'magicien', 'magie', 'witch', 'wizard', 'sortilege', 'grimoire', 'harry potter'], Démon: ['demon', 'demons', 'diable', 'satan', 'exorcisme', 'exorciste', 'possession', 'malediction'], Monstre: ['monstre', 'monstres', 'creature', 'kaiju', 'mutant', 'lovecraft', 'cthulhu'], Robot: ['robot', 'robots', 'cyborg', 'android', 'androide', 'mecha', 'intelligence artificielle'], Polar: ['detective', 'enquete', 'polar', 'meurtre', 'tueur', 'assassin', 'serial killer', 'commissaire', 'inspecteur', 'sherlock'], 'Science-fiction': ['science fiction', 'galaxie', 'astronaute', 'vaisseau', 'extraterrestre', 'alien', 'space opera', 'interstellaire', 'cyberpunk', 'steampunk'], Guerre: ['guerre', 'bataille', 'soldat', 'soldats', 'militaire', 'tranchee', 'nazi', 'poilu', 'resistance'], École: ['ecole', 'lycee', 'college', 'lyceen', 'lyceenne', 'etudiant', 'campus', 'universite'], Cuisine: ['cuisine', 'cuisinier', 'gastronomie', 'restaurant', 'recette', 'patisserie', 'ramen'], Apocalypse: ['apocalypse', 'post apocalyptique', 'survivant', 'survivants', 'fin du monde', 'dystopie', 'bunker'], 'Loup-garou': ['loup garou', 'loups garous', 'lycanthrope', 'werewolf'], Pirate: ['pirate', 'pirates', 'corsaire', 'flibustier', 'boucanier'], Samouraï: ['samourai', 'samourais', 'ninja', 'shogun', 'ronin', 'katana', 'shinobi'], Romance: ['romance', 'romantique', 'histoire d amour', 'premier amour', 'sentimental'], Horreur: ['horreur', 'epouvante', 'terreur', 'gore', 'cauchemar', 'macabre', 'slasher'], Dragon: ['dragon', 'dragons', 'wyvern'], Western: ['western', 'cow boy', 'cowboy', 'far west', 'sheriff', 'lucky luke'], 'Super-héros': ['super heros', 'superheros', 'superhero', 'justicier', 'batman', 'superman', 'avengers', 'x men', 'spider man'], Sport: ['football', 'basket', 'tennis', 'boxe', 'volley', 'baseball', 'rugby', 'natation', 'judo', 'karate', 'arts martiaux'], Fantasy: ['fantasy', 'heroic fantasy', 'elfe', 'elfes', 'orc', 'orcs', 'gobelin', 'paladin', 'licorne'], Isekai: ['isekai', 'autre monde', 'reincarne', 'reincarnation', 'mmorpg', 'monde parallele'], 'Voyage dans le temps': ['voyage dans le temps', 'time travel', 'remonter le temps', 'paradoxe temporel'], Historique: ['moyen age', 'medieval', 'antiquite', 'egypte', 'pharaon', 'viking', 'vikings', 'napoleon', 'croisade', 'templier', 'belle epoque'], Humour: ['humour', 'comedie', 'parodie', 'humoristique', 'hilarant', 'burlesque'], Mafia: ['mafia', 'yakuza', 'gangster', 'gangsters', 'mafieux', 'cartel'], Espionnage: ['espion', 'espions', 'espionnage', 'agent secret', 'guerre froide', 'cia', 'kgb'], Médecine: ['medecin', 'hopital', 'chirurgien', 'infirmiere', 'urgences', 'black jack'], Musique: ['musicien', 'musicienne', 'orchestre', 'piano', 'violon', 'guitare', 'idole', 'idol', 'concert'], 'Tranche de vie': ['tranche de vie', 'slice of life', 'iyashikei']
};
Object.assign(THEMES, {
  Mecha: ['mecha', 'mechas', 'gundam', 'evangelion', 'robot geant', 'robots geants', 'exosquelette'],
  'Magical girl': ['magical girl', 'magical girls', 'fille magique', 'sailor moon', 'madoka', 'cardcaptor'],
  'Jeu vidéo': ['jeu video', 'jeux video', 'gamer', 'gamers', 'videoludique', 'realite virtuelle', 'rpg', 'dungeon'],
  'École de magie': ['ecole de magie', 'academie de magie', 'poudlard', 'harry potter', 'apprenti sorcier', 'apprentie sorciere'],
  Psychologique: ['psychologique', 'psychopathe', 'manipulation mentale', 'folie', 'paranoia', 'huis clos'],
  Survival: ['survival', 'survie', 'death game', 'battle royale', 'jeu mortel', 'jeu de la mort', 'survivre'],
  Ecchi: ['ecchi', 'harem', 'fanservice', 'fan service'],
  Yaoi: ['yaoi', 'boys love', 'shonen ai', 'bl manga'],
  Yuri: ['yuri', 'girls love', 'shojo ai'],
  'Seconde Guerre mondiale': ['seconde guerre mondiale', 'deuxieme guerre mondiale', 'wwii', 'ww2', 'occupation allemande', 'resistants', 'collaboration', 'debarquement', 'shoah', 'ghetto', 'camp de concentration', 'vichy'],
  'Première Guerre mondiale': ['premiere guerre mondiale', 'grande guerre', '14 18', 'poilus', 'tranchees', 'verdun', 'chemin des dames'],
  'Moyen Âge': ['moyen age', 'medieval', 'medievale', 'chevalier', 'chevaliers', 'croisades', 'templiers', 'seigneur', 'chateau fort', 'inquisition'],
  Japon: ['japon', 'japonais', 'japonaise', 'tokyo', 'kyoto', 'osaka', 'okinawa', 'hokkaido', 'nippon', 'edo'],
  Bretagne: ['bretagne', 'breton', 'bretonne', 'morbihan', 'finistere', 'armorique', 'broceliande', 'korrigan', 'ankou', 'saint malo', 'brest', 'quimper', 'lorient', 'vannes'],
  'Égypte antique': ['egypte antique', 'pharaon', 'pharaons', 'pyramide', 'pyramides', 'momie', 'hieroglyphes', 'cleopatre', 'toutankhamon'],
  Antiquité: ['antiquite', 'rome antique', 'empire romain', 'gladiateur', 'gladiateurs', 'grece antique', 'cesar', 'spartiate', 'sparte', 'athenes', 'mythologie grecque', 'olympe'],
  Mythologie: ['mythologie', 'mythologique', 'dieux nordiques', 'asgard', 'odin', 'thor', 'zeus', 'hades', 'valkyrie', 'ragnarok'],
  Viking: ['viking', 'vikings', 'drakkar', 'norrois', 'scandinave'],
  Détective: ['detective prive', 'detective', 'sherlock holmes', 'hercule poirot', 'arsene lupin', 'conan doyle', 'enqueteur'],
  'Chasseur de démons': ['chasseur de demons', 'chasseuse de demons', 'demon slayer', 'exorciste', 'chasseur de monstres', 'chasseur de vampires', 'van helsing'],
  Assassin: ['assassin', 'assassins', 'tueur a gages', 'killer', 'hitman', 'assassin s creed'],
  Idole: ['idole', 'idoles', 'idol', 'idols', 'chanteuse', 'groupe de filles', 'k pop', 'kpop'],
  Cyberpunk: ['cyberpunk', 'cyber punk', 'neon', 'netrunner', 'implants cybernetiques', 'cyberpunk 2077', 'blade runner'],
  Steampunk: ['steampunk', 'steam punk', 'machines a vapeur', 'retrofuturiste', 'dirigeable', 'uchronie victorienne'],
  Uchronie: ['uchronie', 'histoire alternative', 'et si', 'monde alternatif'],
  Dystopie: ['dystopie', 'dystopique', 'totalitaire', 'totalitarisme', 'regime autoritaire', 'big brother', 'societe controlee'],
  Pirate: ['pirate', 'pirates', 'corsaire', 'flibustier', 'boucanier'],
  Espace: ['espace', 'astronaute', 'cosmonaute', 'station spatiale', 'planete mars', 'colonie spatiale', 'exploration spatiale'],
  Alien: ['alien', 'aliens', 'extraterrestre', 'extraterrestres', 'ovni', 'invasion alien', 'predator'],
  Dinosaure: ['dinosaure', 'dinosaures', 'jurassique', 'prehistoire', 'prehistorique', 'homme des cavernes', 'mammouth'],
  Nature: ['ecologie', 'savane', 'biodiversite', 'changement climatique', 'rechauffement climatique'],
  Adolescence: ['adolescent', 'adolescente', 'adolescence', 'ado', 'ados', 'lyceen', 'puberte', 'coming of age'],
  Vengeance: ['vengeance', 'venger', 'revanche', 'se venger', 'justicier'],
  Trahison: ['trahison', 'trahi', 'trahie', 'complot', 'conspiration', 'machination'],
  'Voyage': ['road trip', 'tour du monde', 'voyage initiatique', 'periple', 'expedition', 'explorateur', 'carnet de voyage'],
  Montagne: ['montagne', 'alpinisme', 'alpiniste', 'himalaya', 'escalade', 'everest', 'sommet'],
  Mer: ['marin', 'marins', 'naufrage', 'ocean', 'sous marin', 'capitaine', 'phare', 'baleine'],
  Aviation: ['aviation', 'aviateur', 'aviatrice', 'pilote de chasse', 'avion', 'avions', 'aerodrome', 'escadrille'],
  Automobile: ['course automobile', 'formule 1', 'pilote de course', 'rallye', 'drift', 'tuning', 'circuit'],
  Moto: ['moto', 'motard', 'motards', 'biker', 'bikers', 'sons of anarchy'],
  Football: ['football', 'footballeur', 'footballeuse', 'coupe du monde', 'ligue des champions', 'penalty'],
  Basket: ['basket', 'basketball', 'nba'],
  Baseball: ['baseball', 'base ball', 'lanceur', 'batteur'],
  Tennis: ['tennis', 'tennisman', 'raquette', 'roland garros'],
  'Arts martiaux': ['arts martiaux', 'karate', 'judo', 'kung fu', 'aikido', 'taekwondo', 'boxe', 'mma', 'catch', 'lutte', 'dojo', 'sensei'],
  Échecs: ['echecs', 'shogi', 'jeu de go', 'joueur d echecs', 'grand maitre'],
  Musique: ['musicien', 'musicienne', 'orchestre', 'piano', 'pianiste', 'violon', 'violoniste', 'guitare', 'groupe de rock', 'concert', 'chanteur'],
  Danse: ['danse', 'danseur', 'danseuse', 'ballet', 'danse classique', 'hip hop'],
  Théâtre: ['theatre', 'comedien', 'comedienne', 'acteur', 'actrice', 'cinema', 'tournage', 'realisateur'],
  Art: ['peintre', 'sculpteur', 'sculptrice', 'atelier d artiste', 'calligraphie'],
  Mangaka: ['mangaka', 'auteur de manga', 'dessinateur de manga', 'editeur de manga', 'bakuman'],
  Journalisme: ['journaliste', 'reporter', 'reportage', 'redaction', 'enquete journalistique', 'presse'],
  Politique: ['elections', 'campagne electorale', 'ministre', 'parlement', 'homme politique', 'femme politique'],
  Terrorisme: ['terrorisme', 'terroriste', 'terroristes', 'attentat', 'attentats', 'djihad'],
  Prison: ['prison', 'prisonnier', 'detenu', 'evasion', 'cellule', 'bagne', 'penitencier'],
  Procès: ['proces', 'tribunal', 'avocat', 'avocate', 'cour d assises'],
  Police: ['police', 'policier', 'policiere', 'flic', 'flics', 'gendarme', 'commissariat', 'brigade'],
  Santé: ['cancer', 'hopital', 'psychiatrie', 'handicap', 'depression'],
  Religion: ['religion', 'moine', 'moines', 'abbaye', 'eglise', 'pretre', 'nonne', 'monastere', 'bouddhisme', 'islam', 'bible'],
  Sectes: ['secte', 'sectes', 'gourou', 'culte', 'sacrifice', 'rituel'],
  Occultisme: ['occulte', 'occultisme', 'ouija', 'tarot', 'esoterisme', 'alchimie', 'alchimiste', 'spiritisme'],
  Paranormal: ['paranormal', 'surnaturel', 'phenomene paranormal', 'medium', 'hante', 'maison hantee', 'poltergeist'],
  Lovecraft: ['lovecraft', 'cthulhu', 'necronomicon', 'dieux anciens', 'horreur cosmique'],
  Gothique: ['gothique', 'manoir', 'brume', 'lande', 'cimetiere', 'crypte', 'epouvante gothique'],
  Contes: ['conte', 'contes', 'fee', 'fees', 'princesse', 'prince charmant', 'blanche neige', 'cendrillon', 'petit chaperon'],
  Fantôme: ['fantome', 'fantomes', 'spectre', 'revenant', 'revenants'],
  Sirène: ['sirene', 'sirenes', 'tritons', 'atlantide', 'creature marine'],
  Elfes: ['elfe', 'elfes', 'elfe noir', 'nain', 'nains', 'orc', 'orcs', 'hobbit', 'terre du milieu'],
  Royauté: ['cour royale', 'versailles', 'louis xiv', 'louis xvi', 'marie antoinette', 'couronne royale', 'monarchie'],
  Révolution: ['revolution francaise', 'revolution', 'revolutionnaire', 'terreur', 'guillotine', 'bastille', 'robespierre'],
  'Guerre froide': ['guerre froide', 'rideau de fer', 'urss', 'mur de berlin', 'kgb', 'stasi'],
  'Guerre du Vietnam': ['vietnam', 'viet cong', 'indochine', 'saigon'],
  Colonisation: ['colonisation', 'colonie', 'colons', 'afrique coloniale', 'algerie', 'empire colonial'],
  Esclavage: ['esclavage', 'esclave', 'esclaves', 'abolition', 'plantation'],
  'Far West': ['far west', 'cowboys', 'indiens', 'ranch', 'shérif', 'ruee vers l or', 'chercheur d or'],
  Cirque: ['cirque', 'clown', 'clowns', 'trapeziste', 'forain', 'saltimbanque'],
  Boulangerie: ['boulangerie', 'boulanger', 'patissier', 'patisserie', 'gateau', 'gateaux', 'chocolat'],
  Mode: ['couturier', 'couturiere', 'haute couture', 'defile de mode', 'styliste', 'maquillage'],
  Photographie: ['photographe', 'photographie', 'appareil photo', 'photo reporter'],
  Bibliothèque: ['bibliotheque', 'bibliothecaire', 'libraire', 'librairie', 'livre magique', 'grimoire'],
  Internet: ['reseaux sociaux', 'youtubeur', 'streamer', 'influenceur', 'vtuber', 'hacker', 'hacking'],
  'Intelligence artificielle': ['intelligence artificielle', 'algorithme', 'programme conscient', 'singularite technologique'],
  Clonage: ['clone', 'clones', 'clonage', 'genetique', 'manipulation genetique', 'eugenisme'],
  Virus: ['virus', 'epidemie', 'pandemie', 'contagion', 'quarantaine', 'pathogene'],
  Catastrophe: ['catastrophe', 'tsunami', 'tremblement de terre', 'seisme', 'ouragan', 'volcan', 'meteorite', 'apocalypse climatique'],
});
const THRX = Object.entries(THEMES).map(([t, ws]) => [t, new RegExp('(^| )(' + ws.map(w => norm(w).replace(/ /g, ' ')).join('|') + ')( |$)')]);
const hasTag5 = (b, t) => (b.tags || '').split(/[,;]/).some(x => norm(x) === norm(t));
function suggest5(b) { if (isHidden(b)) return []; const txt = norm([b.title, b.summary, seriesById(b.seriesId)?.name].filter(Boolean).join(' ')); if (txt.length < 6) return []; return THRX.filter(([t, rx]) => rx.test(txt) && !hasTag5(b, t)).map(x => x[0]).slice(0, 6); }
function vEtiq() {
  const sug = new Map(); let nb = 0, nt = 0; const ex = [];
  state.books.forEach(b => { const s = suggest5(b); if (s.length) { nb++; nt += s.length; if (ex.length < 12) ex.push([b, s]); s.forEach(t => sug.set(t, (sug.get(t) || 0) + 1)); } });
  const top = [...sug].sort((a, b) => b[1] - a[1]);
  view.innerHTML = `<div class="row">${back5}<h2 style="flex:3;margin:0;text-align:center">🏷 Étiquettes automatiques</h2></div>
    <p class="mut">Le site repère des thèmes dans les titres, résumés et noms de séries (zombie, vampire, polar…) et propose de les ajouter aux étiquettes. Rien n’est supprimé, seuls des mots sont ajoutés.</p>
    <div class="tiles"><div class="tile"><b>${nb}</b><span>livres concernés</span></div><div class="tile"><b>${nt}</b><span>étiquettes à ajouter</span></div></div>
    ${top.length ? `<h2>Par thème</h2><div class="card">${top.map(([t, n]) => `<span class="chip">${esc(t)} ${n}</span>`).join(' ')}</div><h2>Exemples</h2>${ex.map(([b, s]) => `<div class="card" style="padding:8px 12px"><b>${esc(b.title)}</b> <span class="mut">→ ${s.map(esc).join(', ')}</span></div>`).join('')}
    <div class="row" style="margin-top:12px"><button class="primary" id="et-go">Ajouter ces étiquettes (${nt})</button></div>` : '<p class="mut">Rien à proposer : les fiches sont déjà étiquetées, ou n’ont pas de résumé.</p>'}`;
  wireBack5();
  if ($('#et-go')) $('#et-go').onclick = () => { if (!confirm(`Ajouter ${nt} étiquettes sur ${nb} livres ?`)) return; state.books.forEach(b => { const s = suggest5(b); if (s.length) b.tags = [b.tags, ...s].filter(Boolean).join(', '); }); SK2(); save(); toast(nb + ' livres étiquetés'); vEtiq(); };
}
function SK2() { /* les clés de recherche sont recalculées : on vide le cache en refaisant des objets frais */ state.books = state.books.map(b => ({ ...b })); }

const _vPlus5 = vPlus;
vPlus = function () {
  _vPlus5();
  view.insertAdjacentHTML('afterbegin', [['ambiance', '🎭', 'Par ambiance', 'Sombre, drôle, détente, court, long… combinables'], ['hasard', '🎲', 'Surprends-moi', 'Un livre au hasard dans ta pile à lire'], ['etiq', '🏷', 'Étiquettes automatiques', 'Ajoute des thèmes (zombie, polar…) pour mieux chercher']].map(([k, i, t, d]) => `<div class="card" data-go5="${k}" style="cursor:pointer"><b>${i} ${t}</b><div class="mut">${d}</div></div>`).join(''));
  view.querySelectorAll('[data-go5]').forEach(c => c.onclick = () => { tab = c.dataset.go5; render(); });
};

/* ---------- Type déduit (manga / BD / comics / roman) pour les livres sans type ---------- */
const PUBK = {
  manga: ['kana', 'ki oon', 'kurokawa', 'pika', 'ototo', 'tonkam', 'doki doki', 'akata', 'kaze', 'soleil manga', 'panini manga', 'meian', 'crunchyroll', 'mangetsu', 'noeve grafx', 'taifu', 'vega', 'nobi nobi', 'isan', 'delcourt tonkam', 'glenat manga', 'shueisha', 'kodansha', 'shogakukan', 'kadokawa', 'square enix', 'akata', 'bamboo manga', 'kioon', 'komikku', 'mana books', 'lézard noir'],
  comics: ['urban comics', 'panini comics', 'hi comics', 'huginn', 'black river', 'vestron', 'marvel', 'dc comics', 'image comics', 'dark horse', 'idw', 'boom studios', 'delirium', 'wetta', 'kurokawa comics', 'urban'],
  bd: ['dupuis', 'dargaud', 'le lombard', 'lombard', 'casterman', 'futuropolis', 'fluide glacial', 'vents d ouest', 'bamboo', 'jungle', 'drakoo', 'paquet', 'rue de sevres', 'dupuis', 'glenat', 'delcourt', 'soleil', 'dargaud benelux', 'vents d ouest', 'sarbacane', 'la boite a bulles', 'bd music', 'ankama', 'kennes', 'mosquito', 'steinkis'],
  roman: ['folio', 'gallimard', 'pocket', 'j ai lu', 'livre de poche', 'albin michel', 'robert laffont', 'fleuve', 'bragelonne', 'actes sud', 'flammarion', 'grasset', 'seuil', 'plon', 'belfond', 'points', '10 18', 'hachette', 'nathan', 'bayard', 'rageot', 'gallimard jeunesse', 'milady', 'folio sf', 'le seuil']
};
const TAGK = { manga: ['manga', 'shonen', 'seinen', 'shojo', 'josei', 'anime', 'webtoon', 'manhwa', 'manhua'], comics: ['comics', 'comic', 'super heros', 'marvel', 'dc comics'], bd: ['bande dessinee', 'bd', 'franco belge', 'album'], roman: ['roman', 'novel', 'fiction', 'litterature', 'nouvelles', 'policier', 'thriller'] };
function inferKind5(b) {
  const s = b.seriesId && seriesById(b.seriesId);
  if (s) { const t = serieType(s); if (t) return [t, 'série']; }
  const tg = ' ' + norm(b.tags) + ' ';
  for (const [k, ws] of Object.entries(TAGK)) if (ws.some(w => tg.includes(' ' + w + ' '))) return [k, 'étiquettes'];
  const p = ' ' + norm(b.publisher) + ' ';
  if (p.trim()) for (const k of ['manga', 'comics', 'roman', 'bd']) if (PUBK[k].some(w => p.includes(' ' + norm(w) + ' '))) return [k, 'éditeur'];
  return null;
}
function vTypes() {
  const todo = state.books.filter(b => !b.kind && !b.calibreId && !isHidden(b)), found = []; const bySrc = {}, byKind = {};
  todo.forEach(b => { const r = inferKind5(b); if (r) { found.push([b, r[0]]); bySrc[r[1]] = (bySrc[r[1]] || 0) + 1; byKind[r[0]] = (byKind[r[0]] || 0) + 1; } });
  view.innerHTML = `<div class="row">${back5}<h2 style="flex:3;margin:0;text-align:center">🏷 Type déduit</h2></div>
    <p class="mut">${todo.length} livre(s) sans type. Le site peut en deviner une partie d’après la série (type le plus fréquent), les étiquettes ou l’éditeur.</p>
    <div class="tiles"><div class="tile"><b>${found.length}</b><span>déductibles</span></div><div class="tile"><b>${todo.length - found.length}</b><span>restent sans type</span></div></div>
    ${found.length ? `<h2>D’après</h2><div class="card">${Object.entries(bySrc).map(([k, n]) => `<span class="chip">${k} ${n}</span>`).join(' ')}</div><h2>Types attribués</h2><div class="card">${Object.entries(byKind).map(([k, n]) => `<span class="chip">${KINDS[k]} ${n}</span>`).join(' ')}</div>
    <h2>Exemples</h2>${found.slice(0, 10).map(([b, k]) => `<div class="card" style="padding:8px 12px"><b>${esc(b.title)}</b> <span class="mut">→ ${KINDS[k]}</span></div>`).join('')}
    <div class="row" style="margin-top:12px"><button class="primary" id="ty-go">Appliquer à ${found.length} livre(s)</button></div>` : '<p class="mut">Rien à déduire pour le moment.</p>'}`;
  wireBack5();
  if ($('#ty-go')) $('#ty-go').onclick = () => { if (!confirm(`Attribuer un type à ${found.length} livres ?`)) return; found.forEach(([b, k]) => { if (!b.calibreId) b.kind = k; }); state.books = state.books.map(b => ({ ...b })); save(); toast(found.length + ' livres typés'); vTypes(); };
}
const _vPlus5b = vPlus;
vPlus = function () { _vPlus5b(); view.insertAdjacentHTML('afterbegin', `<div class="card" data-go5b="types" style="cursor:pointer"><b>🏷 Type déduit</b><div class="mut">Devine manga / BD / comics / roman pour les livres sans type</div></div>`); view.querySelector('[data-go5b]').onclick = () => { tab = 'types'; render(); }; };

/* Type déduit : appliqué automatiquement (uniquement aux livres qui n'ont pas de type), sans rien écraser */
function autoTypes() {
  if (!state.books || !state.books.length || document.hidden) return;
  let n = 0; for (const b of state.books) if (!b.kind && !b.calibreId && !isHidden(b)) { const r = inferKind5(b); if (r) { b.kind = r[0]; n++; } }
  if (n) { state.books = state.books.map(b => ({ ...b })); save(); toast(n + ' livre(s) typé(s) automatiquement'); }
}
setTimeout(autoTypes, 8000); setInterval(autoTypes, 60000);
