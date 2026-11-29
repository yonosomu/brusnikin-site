const page = document.querySelector('#page');
const menu = document.querySelector('#navigation');
const {shows, people, news, contacts} = CONTENT;
const api = 'https://45.92.143.94/api';
const scheduleRoutes = new Set(['home', 'afisha', 'show', 'repertoire', 'archive', 'repertoire-pitching', 'pitching-tickets']);
let events = null;
let schedulePending = false;

async function loadSchedule() {
  if (schedulePending) return;
  schedulePending = true;
  let failed = false;
  try {
    const response = await fetch(api + '/performances', {signal: AbortSignal.timeout(10000)});
    if (!response.ok) throw new Error();
    events = await response.json();
  } catch {
    failed = true;
  } finally {
    schedulePending = false;
  }
  if (!page.querySelector('[data-schedule-loading]')) return;
  if (failed) {
    page.innerHTML = '<p role="status">Не удалось загрузить расписание.</p><button class="button">Повторить</button>';
    page.querySelector('button').addEventListener('click', render);
    return;
  }
  render();
}

async function submitApplication(event) {
  event.preventDefault();
  const form = event.currentTarget;
  const button = form.querySelector('button');
  if (button.disabled) return;
  const status = form.querySelector('[role="status"]');
  const fields = Object.fromEntries(new FormData(form));
  const fingerprint = JSON.stringify(fields);
  if (form.dataset.payload !== fingerprint) {
    form.dataset.payload = fingerprint;
    form.dataset.token = crypto.randomUUID();
  }
  button.disabled = true;
  status.textContent = 'Отправляем заявку…';
  try {
    const response = await fetch(api + '/partner-requests', {
      method: 'POST', headers: {'Content-Type': 'application/json'},
      body: JSON.stringify({...fields, token: form.dataset.token}), signal: AbortSignal.timeout(12000)
    });
    if (!response.ok) {
      const messages = {
        429: 'Много отправок подряд. Попробуйте через минуту.',
        422: 'Проверьте имя, контактный email и сообщение.'
      };
      status.textContent = messages[response.status] || 'Не удалось подтвердить отправку. Попробуйте ещё раз.';
      return;
    }
    const receipt = await response.json();
    form.replaceChildren(status);
    status.textContent = 'Заявка №' + receipt.id + ' принята.';
  } catch {
    status.textContent = 'Не удалось подтвердить отправку. Попробуйте ещё раз.';
  } finally {
    button.disabled = false;
  }
}
const escape = value => String(value ?? '').replace(/[&<>"']/g, char => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]));
document.querySelector('#menu-contacts').innerHTML = contacts.map(({name, text}) => {
  const lines = text.split(/\s*\r?\n\s*/).filter(Boolean);
  return '<div class="menu-contact"><strong>' + escape(name) + '</strong>' +
    lines.map(line => line.includes('@')
      ? '<a href="mailto:' + escape(line) + '">' + escape(line) + '</a>'
      : '<span>' + escape(line) + '</span>').join('') + '</div>';
}).join('');
const date = value => value ? value.split('-').reverse().join('.') : '';
const paragraphs = value => (value || '').split(/\n+/).filter(x => x.trim()).map(text => '<p>' + escape(text) + '</p>').join('');
const image = (src, cls = '') => /^https:\/\/|^media\//.test(src || '') ? '<img class="' + cls + '" src="' + escape(src) + '" alt="" loading="lazy">' : '';
const row = (label, href, detail = '') => '<a class="row" href="' + escape(href) + '"><div>' + escape(label) + (detail ? '<small>' + escape(detail) + '</small>' : '') + '</div><span aria-hidden="true">→</span></a>';
const title = text => '<h1>' + escape(text) + '</h1>';
const showLink = id => '#show/' + id;
const profileLink = id => '#person/' + id;
const ticket = event => {
  if (/^https:\/\/(?![^/]*masterbrus\.com(?:\/|$))/i.test(event.url || '')) {
    return '<a class="button" href="' + escape(event.url) + '">Купить билет ↗</a>';
  }
  return '<a class="button" href="#contacts">Уточнить наличие билетов</a>';
};
const eventLine = event => '<article class="event"><div><strong>' + escape(date(event.release_date) + ' · ' + event.time) + '</strong><h3><a href="' + escape(showLink(event.id)) + '">' + escape(event.name) + '</a></h3><p>' + escape(event.place) + '</p></div>' + ticket(event) + '</article>';
const showTile = ([id, show]) => {
  const dates = [...new Set(events.filter(event => event.id === id).map(event => event.release_date))].sort();
  const schedule = dates.length
    ? '<strong class="catalog-dates">' + dates.map(value => '<time datetime="' + escape(value) + '">' + escape(date(value)) + '</time>').join(' ') + '</strong>'
    : '<span class="catalog-no-dates">' + (show.archive ? 'В архиве' : 'Даты уточняются') + '</span>';
  const direction = show.directors.length ? (show.directors.length > 1 ? 'Режиссёры — ' : 'Режиссёр — ') + show.directors.join(', ') : 'Режиссёр не указан';
  return '<a class="catalog-row" href="' + escape(showLink(id)) + '">' +
    '<span class="catalog-image">' + image(show.preview || show.image) + '</span>' +
    '<div class="catalog-info"><h3>' + escape(show.name) + '</h3><p>' + escape(direction) + '</p></div>' +
    '<span class="catalog-schedule">' + schedule + '</span><span class="catalog-arrow" aria-hidden="true">→</span></a>';
};

document.querySelector('#menu').addEventListener('click', () => menu.showModal());
document.querySelector('#close').addEventListener('click', () => menu.close());
menu.addEventListener('click', event => {
  const target = event.target;
  if (target === menu || target.matches('nav, .menu-head') || target.closest('a')) {
    menu.close();
  }
});

function showPage(show, id) {
  const schedule = events.filter(event => event.id === id);
  return '<a href="#' + (show.archive ? 'archive' : 'repertoire') + '">← К спектаклям</a><article class="feature">' +
    image(show.image) + '<div><p>СПЕКТАКЛЬ' + (show.age ? ' · ' + escape(show.age) + '+' : '') + '</p>' + title(show.name) +
    paragraphs(show.intro) + (show.directors.length ? paragraphs((show.directors.length > 1 ? 'Режиссёры — ' : 'Режиссёр — ') + show.directors.join(', ')) : '') +
    (show.duration ? paragraphs('Продолжительность — ' + show.duration + ' мин.') : '') +
    (schedule.length ? row('Ближайшие показы', '#show/' + id + '/schedule') : '') + '</div></article>' +
    '<section class="copy">' + paragraphs(show.text) + '</section>' +
    (show.gallery.length ? '<div class="gallery">' + show.gallery.map(src => image(src)).join('') + '</div>' : '') +
    (show.team.length ? '<h2>Творческая команда</h2><dl>' + show.team.map(item => '<dt>' + escape(item.role) + '</dt><dd>' + escape((item.full_names || []).join(', ')) + '</dd>').join('') + '</dl>' : '') +
    (show.cast.length ? '<h2>В ролях</h2>' + show.cast.map(actor => people[actor.id] ? row(actor.name, profileLink(actor.id)) : paragraphs(actor.name)).join('') : '') +
    (schedule.length ? '<h2 id="schedule">Ближайшие показы</h2>' + schedule.map(eventLine).join('') : '') +
    (show.related.some(key => shows[key]) ? '<h2>Другие постановки</h2>' + show.related.filter(key => shows[key]).map(key => row(shows[key].name, showLink(key))).join('') : '');
}

function fillHomePremiere() {
  const spot = page.querySelector('#home-premiere');
  const heroImage = page.querySelector('#home-show-image');
  const today = new Date().toLocaleDateString('sv-SE', {timeZone: 'Europe/Moscow'});
  const upcoming = (events || []).filter(event => event.release_date >= today)
    .sort((a, b) => (a.release_date + a.time).localeCompare(b.release_date + b.time));
  const featured = upcoming.find(event => event.id === 'bulkin' && shows[event.id])
    || upcoming.find(event => event.premiere && shows[event.id])
    || upcoming.find(event => shows[event.id]);
  if (!featured) { spot.textContent = 'Новые показы скоро появятся.'; return; }
  const show = shows[featured.id];
  const photo = show.image || show.preview;
  if (photo) {
    heroImage.src = photo;
    heroImage.alt = show.name;
  }
  spot.innerHTML = '<a class="show" href="' + escape(showLink(featured.id)) + '">' +
    image(show.preview || photo) + '<div><h3>' + escape(show.name) + '</h3><p>' +
    escape(date(featured.release_date) + ' · ' + featured.time + ' · ' + featured.place) +
    '</p></div><span class="arrow" aria-hidden="true">→</span></a>';
}

function catalog(route) {
  const archive = route === 'archive';
  const pitching = route === 'repertoire-pitching';
  const tabs = [['repertoire', 'Актуальные'], ['archive', 'Архив'], ['repertoire-pitching', 'Питчинг']];
  page.innerHTML = title(archive ? 'Архив спектаклей' : 'Репертуар') +
    '<nav class="tabs" aria-label="Репертуар">' + tabs.map(([key, label]) =>
      '<a href="#' + key + '"' + (route === key ? ' aria-current="page"' : '') + '>' + label + '</a>'
    ).join('') + '</nav>' +
    (pitching ? row('О фестивале и его истории', '#pitching') : '') +
    '<label class="search">Поиск спектакля<input type="search" placeholder="Название или режиссёр"></label><div class="catalog"></div>';
  const pitchingIds = ['bigday', 'pitching2025', 'pitching', 'plotnik'];
  const list = pitching
    ? pitchingIds.filter(id => Object.hasOwn(shows, id)).map(id => [id, shows[id]])
    : Object.entries(shows).filter(([, show]) => archive ? show.archive : !show.archive);
  const search = page.querySelector('input');
  const output = page.querySelector('.catalog');
  function filter() {
    const query = search.value.trim().toLocaleLowerCase('ru').replaceAll('ё','е');
    const matches = list.filter(([, show]) => (show.name + ' ' + show.directors.join(' ')).toLocaleLowerCase('ru').replaceAll('ё','е').includes(query));
    output.innerHTML = matches.map(showTile).join('') || '<p role="status">Спектакли не найдены.</p>';
  }
  search.value = window.history.state?.catalogQuery || '';
  search.addEventListener('input', filter);
  filter();
}

function teamPage() {
  const founder = people['dmitrii-brusnikin'];
  const directorNames = new Set(Object.values(shows).flatMap(show => show.directors));
  const portraits = Object.entries(people).filter(([id]) => id !== 'dmitrii-brusnikin');
  const directors = portraits.filter(([, person]) => directorNames.has(person.name)).slice(0, 6);
  const featuredDirectorIds = new Set(directors.map(([id]) => id));
  const collective = portraits.filter(([id]) => !featuredDirectorIds.has(id));
  const tiles = entries => entries.map(([id, person]) =>
    '<a href="' + escape(profileLink(id)) + '">' + image(person.image) + '<strong>' + escape(person.name) + '</strong></a>'
  ).join('');
  page.innerHTML = title('Команда') +
    '<section class="team-founder"><h2>Дмитрий Брусникин</h2><div class="team-founder-layout">' +
    image(founder?.image) +
    '<div>' + paragraphs('Дмитрий Брусникин — режиссёр, актёр и театральный педагог. Он руководил курсом в Школе-студии МХАТ, на основе которого в 2015 году возникла Мастерская Брусникина.') +
    row('История Мастерской', '#theatre') + '</div></div></section>' +
    '<section class="team-section"><h2>Режиссёры</h2><div class="people">' + tiles(directors) + '</div></section>' +
    '<section class="team-section"><h2>Коллектив</h2><div class="people">' + tiles(collective) + '</div></section>';
}

const sketchProgrammes = [
      ['2026', 'bigday', [
        ['Футбольная небесная лига', 'Сергей Карабань и Мирослав Лашкевич', 'Спортивное мокьюментари', "Дуэт режиссёров превращает сцену в студию спортивного ток-шоу, где разворачивается вымышленная история футбольной лиги."],
        ['Живые газеты 2027. Красная альтернатива', 'Дмитрий Мульков', 'Агитпроп-представление', "Дмитрий Мульков представляет альтернативную версию юбилея Октябрьской революции в форме живой газеты и театрального агитпропа."],
        ['#витчбитч', 'Кирилл Люкевич', 'Документальный спектакль-концерт', "Кирилл Люкевич соединяет шекспировского «Макбета» с документальными свидетельствами и формой концерта."],
        ['Бежать нельзя остаться', 'Саша Никитина', 'Документальный спектакль', "Эскиз по одноимённой книге Алексея Олейникова рассказывает о детях, которым пришлось покинуть дом."],
      ]],
      ['2025', 'pitching2025', [
        ['Авдотья Рязаночка', 'Анжелика Катышева', 'Физический театр', "Анжелика Катышева переосмысляет былину об Авдотье Рязаночке. Историю о силе и мудрости героини рассказывают через движение и фольклорную музыку."],
        ['Павлик Морозов суперзвезда', 'Мирослав Лашкевич', 'Панк-опера', "Рок-опера, написанная студентами МГУ в 1970-х, сатирически переосмысляет советскую легенду о Павлике Морозове."],
        ['Злая тётя', 'Светлана Шуйская', 'Трагикомедия', "Светлана Шуйская соединяет современную драматургию с физическим театром. В центре работы — столкновение разных представлений о справедливости."],
        ['Чёрная пурга', 'Сергей Щедрин', 'Абсурдистский хоррор', "В условном городе Н. герои пытаются найти опору в распадающемся мире. Их разговоры соединяют тревогу и нежный юмор."],
      ]],
      ['2024', 'pitching', [
        ['Ѳ (Фита)', 'Михаил Мещеряков', 'Клоунада', "Сказки Евгения Замятина о Фите встречаются с комедией дель арте, скоморошеством и темой искусственного интеллекта."],
        ['Плотник', 'Алексей Мартынов', 'Физический театр', "Работа по пьесе Лидии Головановой исследует, как простые осмысленные действия помогают обрести опору в условиях неопределённости."],
        ['Гриша не свидетель', 'Андрей Гордин', 'Стендап в стихах', "В эскизе по книге Насти Рябцевой тринадцатилетний Гриша говорит о школьной травле, первой любви и утрате."],
        ['00447', 'Дмитрий Мульков', 'Камерная документальная опера', "Либретто камерной оперы составлено из фрагментов архивных дел о раскулачивании 1930-х годов."],
        ['В дороге', 'Илья Зайцев', 'Притча в ритме джаза', "Герои эскиза по роману Джека Керуака пытаются вырваться из рутины и отправляются на поиски мечты."],
        ['Гномы Гну', 'Саша Пронькин', 'Музыкальная сказка', "По сказкам Умберто Эко. Жители планеты Гну знакомятся с земной цивилизацией и помогают ей справиться с экологической угрозой."],
      ]],
    ];

// Keep the list position with its history entry when opening a detail page.
window.history.scrollRestoration = 'manual';
document.addEventListener('click', event => {
  const link = event.target.closest('a[href^="#"]');
  if (!link || event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
  if (link.matches('[data-return-to-catalog]') && window.history.state?.catalogOrigin) {
    event.preventDefault();
    window.history.back();
    return;
  }
  if (link.hash === location.hash) return;
  const state = {...window.history.state, scrollY: window.scrollY};
  const search = page.querySelector('.search input');
  if (search) state.catalogQuery = search.value;
  window.history.replaceState(state, '');
});

function render() {
  const oldRoutes = {purga:'show/purga', 'show-0047':'show/00447'};
  const hash = location.hash.slice(1) || 'home';
  const [route, id, section] = (Object.hasOwn(oldRoutes, hash) ? oldRoutes[hash] : hash).split('/');
  if (events === null && scheduleRoutes.has(route)) {
    page.innerHTML = '<p data-schedule-loading role="status">Загружаем расписание…</p>';
    loadSchedule();
    return;
  }
  const catalogRoute = ['repertoire', 'archive', 'repertoire-pitching'].includes(route);
  const previousTabs = page.querySelector('.tabs');
  const tabTop = catalogRoute && previousTabs ? previousTabs.getBoundingClientRect().top : null;
  const focusTab = previousTabs?.contains(document.activeElement);
  page.style.minHeight = '';
  const show = Object.hasOwn(shows, id) ? shows[id] : null;
  const person = Object.hasOwn(people, id) ? people[id] : null;
  const article = Object.hasOwn(news, id) ? news[id] : null;
  if (route === 'show' && show) {
    const catalogOrigin = previousTabs?.querySelector('[aria-current]').hash;
    if (catalogOrigin) window.history.replaceState({...window.history.state, catalogOrigin}, '');
    page.innerHTML = showPage(show, id);
    if (window.history.state?.catalogOrigin) {
      page.firstElementChild.href = window.history.state.catalogOrigin;
      page.firstElementChild.dataset.returnToCatalog = '';
    }
  }
  else if (catalogRoute) catalog(route);
  else if (route === 'afisha') page.innerHTML = title('Афиша') + (events.map(eventLine).join('') || '<p>Новые показы скоро появятся.</p>');
  else if (route === 'pitching-tickets') {
    const today = new Date().toLocaleDateString('sv-SE', {timeZone: 'Europe/Moscow'});
    const festivalEvents = events.filter(event =>
      ['bigday', 'pitching2025', 'pitching'].includes(event.id) && event.release_date >= today
    );
    page.innerHTML = '<a href="#pitching">← Питчинг</a>' + title('Билеты на Питчинг') +
      (festivalEvents.length ? festivalEvents.map(eventLine).join('') :
        '<p>Билеты на следующий Питчинг пока не в продаже.</p>' +
        row('Следить за анонсами Мастерской', 'https://t.me/brusnikintsy') +
        row('Посмотреть прошлые выпуски', '#history'));
  }
  else if (route === 'team') teamPage();
  else if (route === 'person' && person) page.innerHTML = '<a href="#team">← Команда</a><div class="feature">' + image(person.image) + '<div>' + title(person.name) + paragraphs(person.intro) + '</div></div><section class="copy">' + paragraphs(person.text) + '</section>' + person.shows.map(key => row(shows[key].name, showLink(key))).join('');
  else if (route === 'news') page.innerHTML = title('Новости') + Object.entries(news).sort(([, a], [, b]) => b.date.localeCompare(a.date)).map(([key, item]) => row(item.name, '#article/' + key, date(item.date))).join('');
  else if (route === 'article' && article) page.innerHTML = '<a href="#news">← Новости</a>' + title(article.name) + paragraphs(date(article.date)) + image(article.image, 'article-photo') + '<section class="copy">' + paragraphs(article.text) + '</section>';
  else if (route === 'contacts') page.innerHTML = title('Контакты') + contacts.map(contact => '<section class="contact"><h2>' + escape(contact.name) + '</h2>' + contact.text.split(/\n+/).map(value => /^[\w.%+\-]+@[\w.\-]+\.[a-z]+$/i.test(value.trim()) ? row(value.trim(), 'mailto:' + value.trim()) : paragraphs(value)).join('') + '</section>').join('');
  else if (route === 'theatre') page.innerHTML = '<a href="#team">← Команда</a>' + title('История Мастерской') + image(CONTENT.groupPhoto, 'article-photo') + '<section class="copy">' + paragraphs(CONTENT.theatre) + paragraphs(CONTENT.history) + '</section>';
  else if (route === 'history') {
    const editions = [
      ['2021', 'Первый Питчинг', 'Питчинг вырос из внутренней лаборатории Мастерской. Команды показывали эскизы, которые могли стать спектаклями.'],
      ['2024', 'Театральный центр «На Плющихе»', 'В программу вошли шесть эскизов. Один из них, «Плотник», позже стал моноспектаклем.', 'pitching'],
      ['2025', 'La’Театр', 'В программе были четыре эскиза, читки молодых авторов и выставка.', 'pitching2025'],
      ['2026', 'Большой день', 'Шестой Питчинг прошёл в ДК Альфа Кристалл. Зрителям предложили выбрать один из четырёх конкурсных эскизов.', 'bigday'],
    ];
    page.innerHTML = '<a href="#pitching">← Питчинг</a>' + title('История Питчинга') +
      '<p>На Питчинге Мастерская показывает театральные идеи на стадии эскиза. Здесь можно проследить, как менялся фестиваль и какие работы выросли из его программы.</p>' +
      '<div class="pitch-history">' + editions.map(([year, name, summary, id]) => {
        const edition = id ? shows[id] : null;
        return '<section class="pitch-edition"><strong class="pitch-year">' + year + '</strong><div><h2>' + escape(name) + '</h2>' +
          paragraphs(summary) + (edition?.text ? '<details><summary>Программа выпуска</summary><div class="copy">' + paragraphs(edition.text) + '</div></details>' : '') +
          (id === 'pitching' && shows.plotnik ? '<details><summary>Как появился «Плотник»</summary><div class="copy">' + paragraphs(shows.plotnik.intro) + paragraphs(shows.plotnik.text) + '</div></details>' : '') +
          '</div></section>';
      }).join('') + '</div>';
  }
  else if (route === 'sketch') {
    const programme = sketchProgrammes.find(([year]) => year === id);
    const sketch = programme && /^\d+$/.test(section || '') ? programme[2][Number(section)] : null;
    page.innerHTML = '<a href="#sketches">← К эскизам</a>';
    if (sketch) {
      const [name, director, genre, description] = sketch;
      const productionId = {'Плотник':'plotnik', 'Чёрная пурга':'purga', '00447':'00447', 'Авдотья Рязаночка':'avdotya'}[name];
      const production = productionId ? shows[productionId] : null;
      const sources = production ? [production.image, ...production.gallery] : [];
      const artwork = sources.find(src => src?.startsWith('media/')) || sources.find(Boolean);
      const gallery = artwork ? '<div class="sketch-media">' + image(artwork, 'sketch-artwork') + '</div>' : '';
      page.innerHTML += '<p class="sketch-kicker">ЭСКИЗ · ' + escape(id) + '</p>' +
        title(name) + paragraphs((director.includes(' и ') ? 'Режиссёры — ' : 'Режиссёр — ') + director) + paragraphs(genre) +
        '<div class="copy">' + paragraphs(description) + '</div>' +
        (productionId && shows[productionId] ? row('Карточка спектакля', showLink(productionId)) : '') +
        gallery;
    } else {
      page.innerHTML += title('Эскиз не найден');
    }
  }
  else if (route === 'sketches' || route === 'results') {
    page.innerHTML = '<a href="#pitching">← Питчинг</a>' + title('Эскизы') +
      '<p>Театральный эскиз — короткая сценическая работа, в которой команда пробует идею, форму и материал будущего спектакля.</p>' +
      '<div class="pitch-history">' + sketchProgrammes.map(([year, id, sketches]) =>
        '<section class="pitch-edition"><h2 class="pitch-year">' + year + '</h2><div><ul class="sketch-list">' +
        sketches.map(([name, director, genre, description]) => '<li><h3>' + escape(name) + '</h3><p>' + escape(director) + ' · ' + escape(genre) + '</p><p class="sketch-description">' + escape(description) + '</p></li>').join('') +
        '</ul>' + (shows[id]?.text ? '<details><summary>Подробности программы</summary><div class="copy">' + paragraphs(shows[id].text) + '</div></details>' : '') +
        '</div></section>'
      ).join('') + '</div>';
  } else {
    const template = document.getElementById(route);
    const supported = ['home','pitching','partners','application'];
    page.replaceChildren((supported.includes(route) && template instanceof HTMLTemplateElement ? template : document.querySelector('#home')).content.cloneNode(true));
    if (route === 'home' || !supported.includes(route)) fillHomePremiere();
    if (route === 'partners' && CONTENT.groupPhoto) page.querySelector('.wide-photo').src = CONTENT.groupPhoto;
  }
  page.querySelector('form')?.addEventListener('submit', submitApplication);
  const history = page.querySelector('.home-history');
  if (history && 'IntersectionObserver' in window && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
    history.classList.add('history-ready');
    const observer = new IntersectionObserver(([entry]) => {
      if (entry.isIntersecting || !history.isConnected) {
        history.classList.remove('history-ready');
        observer.disconnect();
      }
    }, {threshold: 0.08});
    observer.observe(history);
  }
  const savedY = window.history.state?.scrollY;
  if (catalogRoute && (tabTop !== null || savedY != null)) {
    const tabs = page.querySelector('.tabs');
    const shift = savedY != null ? savedY - window.scrollY : tabs.getBoundingClientRect().top - tabTop;
    const targetY = window.scrollY + shift;
    // Even a short list must leave enough space below the tabs to keep them in place.
    const minHeight = Math.ceil(window.innerHeight + shift - page.getBoundingClientRect().top);
    if (minHeight > page.offsetHeight) page.style.minHeight = minHeight + 'px';
    window.scrollTo(0, targetY);
    if (focusTab) tabs.querySelector('[aria-current]').focus({preventScroll:true});
  } else {
    page.focus({preventScroll:true});
    if (savedY != null) window.scrollTo(0, savedY);
    else if (section === 'schedule') page.querySelector('#schedule')?.scrollIntoView();
    else window.scrollTo(0, 0);
  }
}
window.addEventListener('hashchange', render);
render();
