/* Synonymes et mots voisins pour la recherche par mots-clés (accents et majuscules ignorés) */
(function () {
  const G = [
    ['zombie', 'zombi', 'mort vivant', 'morts vivants', 'undead', 'walking dead', 'infecte', 'contamine', 'cadavre', 'goule', 'ghoul', 'epidemie', 'pandemie', 'virus', 'contagion', 'outbreak', 'pourriture', 'dead'],
    ['vampire', 'dracula', 'nosferatu', 'suceur de sang', 'strigoi', 'nosferatu', 'hematophage', 'blood', 'crocs'],
    ['fantome', 'spectre', 'revenant', 'esprit', 'hante', 'ghost', 'poltergeist', 'apparition', 'medium', 'maison hantee', 'yurei', 'yokai', 'spiritisme', 'occulte', 'paranormal', 'surnaturel'],
    ['sorcier', 'sorciere', 'magicien', 'magicienne', 'magie', 'witch', 'wizard', 'enchanteur', 'enchantement', 'sortilege', 'grimoire', 'potion', 'mage noir', 'mages', 'ensorcele', 'harry potter'],
    ['demon', 'diable', 'infernal', 'satan', 'lucifer', 'exorcisme', 'exorciste', 'possession', 'possede', 'oni', 'maudit', 'malediction'],
    ['monstre', 'creature', 'kaiju', 'bete', 'chimere', 'titan', 'geant', 'abomination', 'mutant', 'hybride', 'cryptide', 'lovecraft', 'cthulhu', 'ancien'],
    ['robot', 'cyborg', 'android', 'androide', 'mecha', 'automate', 'intelligence artificielle', 'ia', 'cybernetique', 'machine', 'gundam', 'exosquelette'],
    ['detective', 'enquete', 'polar', 'meurtre', 'crime', 'thriller', 'tueur', 'assassin', 'serial killer', 'criminel', 'policier', 'inspecteur', 'commissaire', 'mystere', 'enigme', 'suspense', 'whodunit', 'sherlock', 'holmes', 'cold case', 'noir'],
    ['espace', 'spatial', 'galaxie', 'astronaute', 'planete', 'science fiction', 'cosmos', 'vaisseau', 'extraterrestre', 'alien', 'ovni', 'space opera', 'stellaire', 'interstellaire', 'mars', 'lune', 'fusee', 'star'],
    ['guerre', 'bataille', 'soldat', 'militaire', 'armee', 'combat', 'tranchee', 'front', 'resistance', 'nazi', 'wwii', 'seconde guerre', 'premiere guerre', '14 18', 'poilu', 'marine', 'general', 'conflit', 'siege', 'legion'],
    ['ecole', 'lycee', 'college', 'etudiant', 'lyceen', 'eleve', 'professeur', 'campus', 'universite', 'academie', 'pensionnat', 'rentree', 'classe'],
    ['cuisine', 'cuisinier', 'gastronomie', 'restaurant', 'recette', 'gourmand', 'patisserie', 'boulanger', 'cafe', 'repas', 'bento', 'ramen', 'sushi', 'gourmet', 'chef cuisinier'],
    ['apocalypse', 'post apocalyptique', 'survivant', 'fin du monde', 'catastrophe', 'dystopie', 'dystopique', 'effondrement', 'survie', 'bunker', 'nucleaire', 'ruines', 'desert', 'wasteland', 'cataclysme', 'extinction', 'resurgence'],
    ['loup garou', 'lycanthrope', 'werewolf', 'garou', 'metamorphe', 'loup', 'lycan', 'wolf'],
    ['pirate', 'corsaire', 'flibustier', 'boucanier', 'forban', 'navire', 'bateau', 'mer', 'ocean', 'marin', 'naufrage', 'capitaine', 'tresor', 'ile', 'one piece'],
    ['samourai', 'ninja', 'sabre', 'shogun', 'ronin', 'katana', 'bushido', 'edo', 'japon feodal', 'sengoku', 'shinobi', 'geisha', 'seppuku'],
    ['amour', 'romance', 'romantique', 'sentimental', 'couple', 'coeur', 'passion', 'mariage', 'lycee amour', 'shojo', 'josei', 'harem', 'drague', 'rencontre', 'love', 'flirt', 'baiser'],
    ['horreur', 'epouvante', 'terreur', 'gore', 'effrayant', 'angoisse', 'cauchemar', 'macabre', 'sanglant', 'creepy', 'slasher', 'peur', 'horrifique', 'glauque', 'sinistre', 'seinen horreur', 'psychologique'],
    ['dragon', 'wyvern', 'draconique', 'dragonnier', 'reptile', 'hydre', 'dinosaure'],
    ['western', 'cow boy', 'cowboy', 'far west', 'shérif', 'sheriff', 'colt', 'indien', 'apache', 'ranch', 'desperado', 'pistolero', 'hors la loi', 'outlaw', 'lucky luke', 'blueberry'],
    ['super heros', 'superheros', 'superhero', 'justicier', 'masque', 'vigilante', 'cape', 'batman', 'superman', 'avengers', 'x men', 'spider man', 'marvel', 'dc comics', 'hero', 'pouvoirs', 'mutants', 'ligue de justice'],
    ['sport', 'football', 'basket', 'tennis', 'boxe', 'volley', 'baseball', 'rugby', 'natation', 'athletisme', 'cyclisme', 'course', 'judo', 'karate', 'arts martiaux', 'tournoi', 'championnat', 'competition', 'golf', 'ski', 'handball', 'echecs', 'shogi', 'go'],
    ['fantasy', 'fantastique', 'heroic fantasy', 'epee et sorcellerie', 'elfe', 'nain', 'orc', 'royaume', 'quete', 'chevalier', 'magique', 'legende', 'mythologie', 'dieu', 'dieux', 'divin', 'paladin', 'gobelin', 'troll', 'licorne', 'fee'],
    ['isekai', 'autre monde', 'reincarne', 'reincarnation', 'renaitre', 'transporte', 'invoque', 'heros invoque', 'monde parallele', 'dimension', 'portail', 'rpg', 'jeu video', 'game', 'mmorpg', 'niveau', 'aventurier', 'guilde'],
    ['voyage dans le temps', 'temporel', 'paradoxe', 'futur', 'passe', 'uchronie', 'time travel', 'machine a remonter', 'boucle', 'remonter le temps', 'rewind'],
    ['historique', 'histoire', 'moyen age', 'medieval', 'antiquite', 'rome', 'romain', 'gaulois', 'grec', 'egypte', 'egyptien', 'pharaon', 'viking', 'celte', 'renaissance', 'revolution', 'napoleon', 'empire', 'roi', 'reine', 'chevalerie', 'croisade', 'templier', 'xviiie', 'xixe', 'belle epoque'],
    ['biographie', 'autobiographie', 'memoires', 'temoignage', 'reportage', 'documentaire', 'recit vrai', 'histoire vraie', 'inspire de faits reels', 'journal', 'carnet de voyage', 'souvenirs', 'vecu'],
    ['humour', 'comedie', 'drole', 'parodie', 'satire', 'comique', 'gag', 'rigolo', 'burlesque', 'delirant', 'absurde', 'humoristique', 'farce', 'humour noir'],
    ['enfant', 'jeunesse', 'ado', 'adolescent', 'petit', 'bebe', 'famille', 'conte', 'jeune public', 'mignon', 'kodomo', 'tout public'],
    ['animal', 'chat', 'chien', 'cheval', 'oiseau', 'nature', 'faune', 'zoo', 'ferme', 'renard', 'ours', 'lapin', 'souris', 'poney', 'felin', 'canide', 'neko'],
    ['mafia', 'yakuza', 'gangster', 'truand', 'cartel', 'parrain', 'mafieux', 'triade', 'pegre', 'banditisme', 'braquage', 'voyou', 'prison', 'evasion'],
    ['espion', 'espionnage', 'agent secret', 'spy', 'cia', 'kgb', 'guerre froide', 'infiltre', 'complot', 'conspiration', 'taupe', 'services secrets'],
    ['medecin', 'medical', 'hopital', 'docteur', 'chirurgien', 'infirmier', 'infirmiere', 'urgences', 'maladie', 'sante', 'psychiatrie', 'patient', 'clinique', 'black jack'],
    ['musique', 'musicien', 'chanteur', 'groupe de rock', 'orchestre', 'piano', 'violon', 'guitare', 'idole', 'idol', 'concert', 'chanson', 'jazz', 'rock', 'band', 'danse', 'danseur', 'ballet'],
    ['yaoi', 'bl', 'boys love', 'shonen ai', 'homosexuel', 'gay', 'lgbt', 'lgbtq'],
    ['yuri', 'girls love', 'gl', 'lesbien', 'shojo ai'],
    ['erotique', 'ecchi', 'hentai', 'adulte', 'sensuel', 'charme', 'seduction', 'sexy', 'sexe', 'nu'],
    ['voiture', 'course automobile', 'pilote', 'moto', 'automobile', 'formule 1', 'circuit', 'rallye', 'road trip', 'camion', 'routier', 'bolide'],
    ['avion', 'aviateur', 'aviation', 'pilote de chasse', 'aerien', 'escadrille', 'ciel', 'dirigeable', 'zeppelin', 'helicoptere'],
    ['montagne', 'alpinisme', 'alpiniste', 'escalade', 'randonnee', 'sommet', 'himalaya', 'trek', 'glacier', 'neige'],
    ['steampunk', 'cyberpunk', 'retro futuriste', 'vapeur', 'cyber', 'neon', 'hacker', 'virtuel', 'realite virtuelle', 'matrice', 'netrunner', 'techno'],
    ['bretagne', 'breton', 'celtique', 'armor', 'morbihan', 'finistere', 'korrigan', 'ankou', 'brocéliande', 'merlin', 'arthur', 'avalon', 'druide'],
    ['religion', 'eglise', 'moine', 'abbaye', 'pretre', 'inquisition', 'bible', 'saint', 'pape', 'cathedrale', 'monastere', 'islam', 'bouddhisme', 'temple'],
    ['politique', 'election', 'president', 'pouvoir', 'ministre', 'gouvernement', 'democratie', 'dictature', 'terrorisme', 'attentat', 'revolte', 'rebellion', 'insurrection'],
    ['ecologie', 'environnement', 'climat', 'pollution', 'planete en danger', 'foret', 'agriculture', 'paysan', 'jardin', 'potager', 'campagne', 'rural'],
    ['voyage', 'aventure', 'exploration', 'explorateur', 'expedition', 'tour du monde', 'road movie', 'periple', 'odyssee', 'decouverte', 'globe trotter', 'jungle', 'safari', 'archeologue', 'indiana jones'],
    ['tranche de vie', 'slice of life', 'quotidien', 'iyashikei', 'vie quotidienne', 'chronique', 'ordinaire', 'quotidienne', 'cosy'],
    ['peinture', 'artiste', 'dessinateur', 'mangaka', 'atelier', 'sculpture', 'musee', 'peintre', 'dessin', 'illustrateur', 'calligraphie', 'photographe'],
    ['jeu', 'jeux de societe', 'poker', 'casino', 'pari', 'jeu de cartes', 'death game', 'battle royale', 'survival game', 'jeu mortel', 'jeu de survie', 'enjeu mortel'],
    ['enfance', 'souvenir', 'nostalgie', 'grandir', 'adolescence', 'passage a l age adulte', 'coming of age', 'premier amour', 'jeunesse perdue'],
    ['superpouvoir', 'pouvoir psychique', 'telepathie', 'telekinesie', 'esper', 'psychique', 'don', 'capacite speciale', 'alchimie', 'alchimiste', 'chakra', 'ki', 'aura', 'stand', 'nen']
  ];
  const norm2 = s => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, ' ').trim();
  const groups = SYN_GROUPS.map(g => g.map(norm2)).concat(G.map(g => g.map(norm2)));
  // fusionne les groupes qui partagent un mot, puis reconstruit la table
  const idx = new Map(); const merged = [];
  groups.forEach(g => {
    let target = null;
    g.forEach(w => { if (idx.has(w)) { const t = idx.get(w); if (!target) target = t; else if (t !== target) { t.forEach(x => { target.add(x); idx.set(x, target); }); const i = merged.indexOf(t); if (i >= 0) merged.splice(i, 1); } } });
    if (!target) { target = new Set(); merged.push(target); }
    g.forEach(w => { target.add(w); idx.set(w, target); });
  });
  SYN.clear();
  const SHORT = new Set(['histoire', 'petit', 'noir', 'front', 'ciel', 'nature', 'journal', 'jeu', 'game', 'passe', 'futur', 'famille', 'hero', 'combat', 'machine', 'ancien', 'blood', 'dead', 'star', 'mars', 'lune', 'masque', 'cape', 'pouvoirs', 'classe', 'saint', 'chat', 'chien', 'coeur', 'couple', 'course', 'general', 'marine', 'mage', 'roi', 'reine', 'adulte', 'enfant', 'jeunesse', 'ado', 'rock', 'band', 'danse', 'desert', 'neige', 'ruines', 'virus', 'esprit', 'medium', 'bete', 'loup', 'cyber', 'techno', 'ordinaire', 'chronique', 'souvenir', 'souvenirs', 'vecu', 'tournoi', 'pouvoir', 'monde', 'dieu', 'dieux', 'empire', 'temple', 'revolution', 'quete', 'royaume', 'passion', 'rencontre', 'love', 'sexe', 'charme', 'prison', 'evasion', 'ferme', 'campagne', 'rural', 'jardin', 'cafe', 'repas', 'mer', 'ocean', 'bateau', 'navire', 'ile', 'sommet', 'trek', 'don', 'ia', 'bl', 'gl', 'go', 'ki', 'nu', 'cia', 'rpg', 'dc', 'x men', 'ia', 'bl', 'gl', 'go', 'ki', 'nu', 'cia', 'rpg', 'don', ]);
  // les mots trop courts ne servent que de clé de recherche, jamais de résultat (évite les faux positifs)
  merged.forEach(set => { const all = [...set]; const targets = all.filter(w => !(w.length <= 3 || SHORT.has(w))); all.forEach(w => { SYN.set(w, targets); const s = (typeof stemW === 'function') ? stemW(w) : w; if (!SYN.has(s)) SYN.set(s, targets); }); });
})();
