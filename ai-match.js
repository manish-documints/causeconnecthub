// Find My Match: finds the listings closest to what a student describes.
// A small open-source model (all-MiniLM-L6-v2) runs inside the visitor's browser,
// so there is no server, no account, no key and no cost. New cards are picked up automatically.
(() => {
    const LIBRARY = 'https://cdn.jsdelivr.net/npm/@huggingface/transformers@3.8.1/dist/transformers.min.js';
    const MODEL = 'Xenova/all-MiniLM-L6-v2';
    const CACHE_KEY = 'cch_match_vectors';
    const SHOW = 5;
    const MIN_SIMILARITY = 0.25; // below this, with no shared topic, it isn't really a match

    const form = document.getElementById('aiForm');
    if (!form) return;
    const input = document.getElementById('aiInput');
    const button = form.querySelector('button');
    const log = document.getElementById('aiLog');
    const panel = document.getElementById('aiPanel');
    const toggle = document.getElementById('aiToggle');
    let status; // the reply bubble currently being worked on
    let previous = ''; // the last search, so "only remote ones" can build on it

    const text = (card, selector) => card.querySelector(selector)?.textContent.trim().replace(/\s+/g, ' ') || '';
    const listings = cchListings(document).map(({ card, slug }) => {
        const item = {
            slug,
            name: text(card, 'h3'),
            type: card.dataset.type || '',
            where: text(card, '.meta-text'),
            mode: (card.dataset.location || '').toLowerCase(),
            desc: text(card, '.card-desc'),
            looking: text(card, '.box-text'),
            subjects: [...card.querySelectorAll('.subject-label')].map(label => label.textContent.trim())
        };
        item.summary = `${item.name}. ${item.type}. ${item.subjects.join(', ')}. ${item.desc} ${item.looking}`;
        return item;
    });

    // Words a student might type, and the subject labels they point to
    const interests = [
        [/\b(biology|bio)\b/, ['Biology', 'Pre-med']],
        [/\b(science|stem)\b/, ['STEM']],
        [/\b(medicine|medical|doctor|nurs\w*|pre-?med|health)\b/, ['Pre-med', 'Biology', 'Public Health']],
        [/\b(chem\w*)\b/, ['Chemistry']],
        [/\b(physics|space|astronom\w*)\b/, ['Physics']],
        [/\b(math\w*)\b/, ['Mathematics']],
        [/\b(cod(e|ing)|program\w*|computer\w*|tech\w*|apps?|software|ai)\b/, ['Computer Science']],
        [/\b(engineer\w*|robot\w*|build(ing)? things)\b/, ['Engineering']],
        [/\b(environment\w*|climate|nature|sustainab\w*)\b/, ['Environmental Science', 'Environmental']],
        [/\b(animals?|pets?|wildlife|dogs?|cats?)\b/, ['Animal Advocacy']],
        [/\b(mental health|psycholog\w*|wellbeing|well-being)\b/, ['Mental Health', 'Psychology']],
        [/\b(econ\w*|financ\w*|money)\b/, ['Economics']],
        [/\b(business|entrepreneur\w*|startups?|marketing)\b/, ['Business', 'Entrepreneurship']],
        [/\b(law|lawyer|legal)\b/, ['Law']],
        [/\b(politic\w*|government|policy)\b/, ['Politics']],
        [/\b(art|arts|drawing|painting|photograph\w*)\b/, ['Art', 'Visual Arts']],
        [/\b(design\w*|architect\w*|fashion)\b/, ['Design']],
        [/\b(writ(e|ing|er)|poetry|journalism|books?|literature|reading)\b/, ['Writing', 'Literature']],
        [/\b(music\w*|sing\w*)\b/, ['Music']],
        [/\b(history)\b/, ['History']],
        [/\b(teach\w*|tutor\w*|education)\b/, ['Education Access', 'Education']],
        [/\b(equality|equity|rights|gender|women|girls|feminis\w*)\b/, ['Equity & Rights', 'Equity', 'Rights']],
        [/\b(community|volunteer\w*|service|help(ing)? (people|others))\b/, ['Community Support']],
        [/\b(leader\w*)\b/, ['Youth Empowerment', 'Leadership']]
    ];
    const states = {
        alabama: 'AL', alaska: 'AK', arizona: 'AZ', arkansas: 'AR', california: 'CA', colorado: 'CO', connecticut: 'CT',
        delaware: 'DE', florida: 'FL', georgia: 'GA', hawaii: 'HI', idaho: 'ID', illinois: 'IL', indiana: 'IN', iowa: 'IA',
        kansas: 'KS', kentucky: 'KY', louisiana: 'LA', maine: 'ME', maryland: 'MD', massachusetts: 'MA', michigan: 'MI',
        minnesota: 'MN', mississippi: 'MS', missouri: 'MO', montana: 'MT', nebraska: 'NE', nevada: 'NV',
        'new hampshire': 'NH', 'new jersey': 'NJ', 'new mexico': 'NM', 'new york': 'NY', 'north carolina': 'NC',
        'north dakota': 'ND', ohio: 'OH', oklahoma: 'OK', oregon: 'OR', pennsylvania: 'PA', 'rhode island': 'RI',
        'south carolina': 'SC', 'south dakota': 'SD', tennessee: 'TN', texas: 'TX', utah: 'UT', vermont: 'VT',
        virginia: 'VA', washington: 'WA', 'west virginia': 'WV', wisconsin: 'WI', wyoming: 'WY'
    };

    // Very general labels count for less than specific ones
    const broad = ['STEM', 'Community Support', 'Youth Empowerment'];

    // Understand the plain requests (remote, a state, a competition, free) that a model tends to blur
    function read(query) {
        const q = query.toLowerCase();
        const state = Object.keys(states).sort((a, b) => b.length - a.length).find(name => new RegExp(`\\b${name}\\b`).test(q));
        return {
            subjects: new Set(interests.filter(([words]) => words.test(q)).flatMap(([, labels]) => labels)),
            remote: /\b(remote\w*|online|virtual\w*|from home)\b/.test(q),
            inPerson: /\b(in[- ]person|near me|local\w*)\b/.test(q),
            competition: /\b(compet\w*|contests?|olympiad)\b/.test(q),
            research: /\bresearch\b/.test(q),
            free: /\bfree\b/.test(q),
            state,
            words: q.match(/[a-z]{4,}/g) || []
        };
    }

    function allowed(item, want) {
        if (want.remote && !want.inPerson && !/remote|virtual|both|hybrid|international/.test(item.mode)) return false;
        if (want.inPerson && !want.remote && !/person|both|hybrid/.test(item.mode)) return false;
        if (want.free && /\b(fee|fees|tuition)\b|USD ?\d|\$\d/i.test(`${item.desc} ${item.looking}`)) return false;
        return true;
    }

    function rank(want, scoreOf, minimum) {
        return listings.filter(item => allowed(item, want)).map(item => {
            const matched = item.subjects.filter(subject => want.subjects.has(subject))
                .sort((a, b) => broad.includes(a) - broad.includes(b)).slice(0, 2);
            const reasons = [...matched];
            const similarity = scoreOf(item);
            let score = similarity + matched.reduce((sum, subject) => sum + (broad.includes(subject) ? 0.04 : 0.14), 0);
            if (want.competition && item.type === 'Competition') { score += 0.2; reasons.push('Competition'); }
            if (want.research && item.type === 'Research') { score += 0.1; reasons.push('Research'); }
            if (want.state) {
                const abbreviation = new RegExp(`, ${states[want.state]}\\b`);
                if (item.where.toLowerCase().includes(want.state) || abbreviation.test(item.where)) {
                    score += 0.2;
                    reasons.push(want.state.replace(/\b\w/g, letter => letter.toUpperCase()));
                }
            }
            const relevant = reasons.length > 0 || similarity >= minimum;
            if (want.remote) reasons.push('Remote friendly');
            if (want.inPerson) reasons.push('In person');
            return { item, score, reasons, relevant };
        }).filter(match => match.relevant).sort((a, b) => b.score - a.score).slice(0, SHOW);
    }

    // ── The model ──
    let extractorPromise;
    function loadModel() {
        extractorPromise ||= import(LIBRARY).then(({ pipeline, env }) => {
            env.allowLocalModels = false;
            return pipeline('feature-extraction', MODEL, {
                dtype: 'q8',
                progress_callback: update => {
                    if (button.disabled && update.status === 'progress' && update.file.endsWith('.onnx')) {
                        status.textContent = `Getting ready… ${Math.round(update.progress)}%`;
                    }
                }
            });
        });
        extractorPromise.catch(() => { extractorPromise = null; });
        return extractorPromise;
    }

    async function embed(extractor, sentences) {
        const output = await extractor(sentences, { pooling: 'mean', normalize: true });
        return output.tolist().map(vector => vector.map(n => Math.round(n * 10000) / 10000));
    }

    // Each listing is read once, then remembered in this browser until its text changes
    const fingerprint = string => {
        let hash = 5381;
        for (let i = 0; i < string.length; i++) hash = (hash * 33 ^ string.charCodeAt(i)) >>> 0;
        return hash.toString(36);
    };
    async function listingVectors(extractor) {
        let cache = {};
        try { cache = JSON.parse(localStorage.getItem(CACHE_KEY)) || {}; } catch (e) { /* storage blocked */ }
        const keys = listings.map(item => fingerprint(item.summary));
        const missing = listings.map((item, i) => i).filter(i => !cache[keys[i]]);
        for (let start = 0; start < missing.length; start += 8) {
            status.textContent = `Reading listings… ${start} of ${missing.length}`;
            const batch = missing.slice(start, start + 8);
            const vectors = await embed(extractor, batch.map(i => listings[i].summary));
            batch.forEach((i, n) => { cache[keys[i]] = vectors[n]; });
        }
        if (missing.length) {
            try { localStorage.setItem(CACHE_KEY, JSON.stringify(Object.fromEntries(keys.map(key => [key, cache[key]])))); } catch (e) { /* storage full or blocked */ }
        }
        return new Map(listings.map((item, i) => [item, cache[keys[i]]]));
    }

    // ── The chat ──
    const make = (tag, className, content) => Object.assign(document.createElement(tag), { className, textContent: content || '' });

    function say(className, content) {
        const bubble = make('div', `ai-msg ${className}`, content);
        log.append(bubble);
        log.scrollTop = log.scrollHeight;
        return bubble;
    }

    function card({ item, reasons }) {
        const link = make('a', 'ai-result');
        link.href = `listing.html#${item.slug}`;
        const tags = make('span', 'ai-tags');
        tags.append(...(reasons.length ? reasons : ['Close to what you described']).map(reason => make('span', '', reason)));
        const short = item.desc.length > 90 ? item.desc.slice(0, 90).replace(/\s+\S*$/, '') + '…' : item.desc;
        link.append(
            make('strong', '', item.name),
            make('span', 'ai-where', [item.type, item.where].filter(Boolean).join(' · ')),
            make('span', 'ai-desc', short),
            tags
        );
        return link;
    }

    function answer(question, message, matches) {
        status.textContent = message;
        log.append(...matches.map(card));
        // keep the question in view, so the best match is the first thing you see
        log.scrollTop = question.offsetTop - 10;
    }

    async function search(typed) {
        const question = say('ai-user', typed);
        if (/^(hi|hello|hey|thanks|thank you|thx|ok|okay)\b[\s!.]*$/i.test(typed)) {
            say('ai-bot', /^(th|ok)/i.test(typed) ? "You're welcome! Want me to look for something else?" : 'Hi! What are you interested in? A subject or a cause is a great start.');
            return;
        }
        // "only remote ones" or "just competitions" narrows the last search instead of starting over
        const now = read(typed);
        const narrows = now.remote || now.inPerson || now.free || now.competition || now.research || now.state;
        const query = previous && narrows && !now.subjects.size && typed.split(/\s+/).length <= 5 ? `${previous} ${typed}` : typed;
        previous = query;
        const want = read(query);

        button.disabled = true;
        status = say('ai-bot', 'Getting ready…');
        try {
            const extractor = await loadModel();
            const vectors = await listingVectors(extractor);
            status.textContent = 'Matching…';
            const [mine] = await embed(extractor, [query]);
            const matches = rank(want, item => vectors.get(item).reduce((sum, n, i) => sum + n * mine[i], 0), MIN_SIMILARITY);
            answer(question, matches.length ? 'Here are your best matches:' : "I couldn't find a good match. Try naming a subject or a cause you care about.", matches);
        } catch (error) {
            // Old browser or no connection to the model: still give an answer, from matching words
            console.warn('Find My Match used keyword search:', error);
            const matches = rank(want, item => {
                const summary = item.summary.toLowerCase();
                return want.words.filter(word => summary.includes(word)).length * 0.05;
            }, 0.05);
            answer(question, matches.length ? "Smart matching couldn't load, so I matched these by keywords:" : "Smart matching couldn't load. Try the search bar on this page.", matches);
        } finally {
            button.disabled = false;
        }
    }

    function open(show) {
        panel.hidden = !show;
        toggle.setAttribute('aria-expanded', show);
        toggle.querySelector('img').hidden = show;
        toggle.querySelector('span').hidden = !show;
        if (!show) return;
        loadModel().catch(() => {});
        if (matchMedia('(pointer: fine)').matches) input.focus({ preventScroll: true });
    }
    toggle.addEventListener('click', () => open(panel.hidden));
    document.getElementById('aiClose').addEventListener('click', () => { open(false); toggle.focus(); });
    document.addEventListener('keydown', event => {
        if (event.key === 'Escape' && !panel.hidden) { open(false); toggle.focus(); }
    });

    form.addEventListener('submit', event => {
        event.preventDefault();
        const typed = input.value.trim();
        if (!typed || button.disabled) return;
        input.value = '';
        search(typed);
    });
    document.querySelectorAll('.ai-example').forEach(example => example.addEventListener('click', () => {
        if (!button.disabled) search(example.textContent);
    }));
})();
