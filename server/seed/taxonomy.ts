// Starting taxonomy. Everything here is editable by the owner afterwards.
//
// Design rules (v2):
//  • A category answers "what is it" (jewellery, home object, experience…). One card = one primary category.
//  • The subject a gift serves (food, music, nature…) is an `interest` tag, so an interest can be detected
//    across formats: a cookbook, a cooking class and a spice set all carry `gastronomy`.
//  • Format (thing / experience / long-term hobby) is the card `type`, never a category.

export const CATEGORIES: { slug: string; name: string; icon: string; subs: [string, string][] }[] = [
  { slug: 'jewelry', name: 'Украшения и часы', icon: '💍', subs: [
    ['necklaces', 'Колье и подвески'], ['rings', 'Кольца'], ['earrings', 'Серьги'], ['bracelets', 'Браслеты'], ['watches', 'Часы'],
  ] },
  { slug: 'wardrobe', name: 'Одежда и аксессуары', icon: '👜', subs: [
    ['bags', 'Сумки'], ['knitwear', 'Трикотаж'], ['loungewear', 'Домашняя одежда'], ['scarves', 'Шарфы и платки'], ['small-acc', 'Мелкие аксессуары'],
  ] },
  { slug: 'beauty', name: 'Красота и уход', icon: '🧴', subs: [
    ['fragrance', 'Ароматы'], ['skincare', 'Уход за кожей'], ['makeup', 'Макияж'], ['bath', 'Ванна и отдых'],
  ] },
  { slug: 'home', name: 'Дом и уют', icon: '🕯️', subs: [
    ['candles', 'Свечи и ароматы для дома'], ['lighting', 'Свет'], ['decor', 'Декор'], ['textiles', 'Текстиль'],
    ['tableware', 'Посуда'], ['plants', 'Растения'],
  ] },
  { slug: 'tech', name: 'Гаджеты', icon: '🎧', subs: [
    ['audio', 'Звук'], ['photo-video', 'Фото и видео'], ['reading', 'Чтение'], ['smart', 'Умные вещи'],
  ] },
  { slug: 'books', name: 'Книги', icon: '📚', subs: [
    ['fiction', 'Художественные'], ['nonfiction', 'Нон-фикшн'], ['art-books', 'Артбуки и фотоальбомы'], ['book-services', 'Книжные подписки'],
  ] },
  { slug: 'hobby', name: 'Хобби и досуг', icon: '🎨', subs: [
    ['drawing', 'Рисование'], ['crafts', 'Рукоделие'], ['music', 'Музыка'], ['games', 'Игры и головоломки'], ['stationery', 'Канцелярия'],
  ] },
  { slug: 'collectibles', name: 'Коллекционное', icon: '🧸', subs: [
    ['figures', 'Фигурки и миниатюры'], ['vinyl', 'Винил'], ['stones', 'Камни и минералы'], ['vintage', 'Винтажные находки'], ['models', 'Модели и конструкторы'],
  ] },
  { slug: 'food', name: 'Еда и напитки', icon: '🍫', subs: [
    ['sweets', 'Сладости'], ['coffee-tea', 'Кофе и чай'], ['wine', 'Вино и напитки'], ['gourmet', 'Деликатесы'],
  ] },
  { slug: 'experiences', name: 'Впечатления', icon: '✈️', subs: [
    ['wellness', 'SPA и забота о себе'], ['gastro', 'Гастрономия'], ['culture', 'Концерты и культура'], ['workshops', 'Мастер-классы'],
    ['trips', 'Поездки'], ['adventure', 'Приключения и активность'],
  ] },
  { slug: 'personal', name: 'Именные и памятные вещи', icon: '💌', subs: [
    ['named', 'С именем или датой'], ['memories', 'Фото и воспоминания'], ['messages', 'Письма и послания'],
  ] },
  { slug: 'together', name: 'Время вместе', icon: '🫶', subs: [
    ['dates', 'Свидания'], ['rituals', 'Совместные ритуалы'], ['surprises', 'Сюрпризы'],
  ] },
];

export type Dimension = 'aesthetic' | 'material' | 'color' | 'functional' | 'emotional' | 'lifestyle' | 'interest';

// [slug, name, dimension, hint for the owner]
export const TAGS: [slug: string, name: string, dim: Dimension, hint: string][] = [
  ['minimalist', 'Минимализм', 'aesthetic', 'чистые формы, ничего лишнего'],
  ['classic', 'Классика', 'aesthetic', 'проверенное временем, традиционное'],
  ['elegant', 'Элегантность', 'aesthetic', 'изысканное, «на выход»'],
  ['modern', 'Современный стиль', 'aesthetic', 'актуальный дизайн, смелые формы'],
  ['vintage', 'Винтаж', 'aesthetic', 'ретро, с историей'],
  ['romantic-look', 'Нежная эстетика', 'aesthetic', 'мягкое, романтичное, цветочное'],
  ['playful', 'Игривость', 'aesthetic', 'весёлое, необычное, с юмором'],
  ['luxury', 'Роскошь', 'aesthetic', 'премиальное, статусное'],
  ['artistic', 'Авторское', 'aesthetic', 'ручная работа, художественный объект'],

  ['gold', 'Золото и золотистое', 'material', ''],
  ['silver', 'Серебро и серебристое', 'material', ''],
  ['leather', 'Кожа', 'material', ''],
  ['wood', 'Дерево', 'material', ''],
  ['ceramic', 'Керамика и фарфор', 'material', ''],
  ['glass', 'Стекло', 'material', ''],
  ['textile', 'Мягкий текстиль', 'material', 'шерсть, кашемир, хлопок, шёлк'],
  ['natural-materials', 'Природные материалы', 'material', 'лён, камень, ротанг, растения'],

  ['pastel', 'Пастельные', 'color', ''],
  ['neutral', 'Нейтральные', 'color', 'бежевый, молочный, серый'],
  ['dark', 'Тёмные', 'color', 'чёрный, графит, глубокие оттенки'],
  ['bright', 'Яркие', 'color', ''],
  ['warm', 'Тёплые оттенки', 'color', 'терракота, карамель, янтарь'],
  ['cool', 'Холодные оттенки', 'color', 'голубой, мятный, лавандовый'],

  ['practical', 'Практичное', 'functional', 'решает задачу, пользуешься постоянно'],
  ['decorative', 'Для красоты', 'functional', 'радует глаз, без утилитарной задачи'],
  ['everyday', 'На каждый день', 'functional', ''],
  ['portable', 'Всегда с собой', 'functional', ''],
  ['collectible', 'Коллекционное', 'functional', ''],
  ['customizable', 'Персонализация', 'functional', 'имя, дата, гравировка, своё фото'],
  ['tech', 'Технологичное', 'functional', ''],

  ['romantic', 'Романтика', 'emotional', ''],
  ['sentimental', 'Воспоминания', 'emotional', 'про общее прошлое'],
  ['personal', 'Лично про человека', 'emotional', 'сделано именно для него'],
  ['nostalgic', 'Ностальгия', 'emotional', 'ретро, детство'],
  ['surprising', 'Сюрприз', 'emotional', 'неожиданное, интрига'],
  ['meaningful', 'Со смыслом', 'emotional', 'символичное'],

  ['cozy', 'Уют', 'lifestyle', ''],
  ['relaxing', 'Расслабление', 'lifestyle', ''],
  ['self-care', 'Забота о себе', 'lifestyle', ''],
  ['creative', 'Творчество', 'lifestyle', 'сделать что-то своими руками'],
  ['social', 'В компании', 'lifestyle', ''],
  ['active', 'Активность', 'lifestyle', ''],
  ['adventurous', 'Приключения', 'lifestyle', 'новые места и ощущения'],
  ['intellectual', 'Узнать новое', 'lifestyle', ''],

  ['i-gastronomy', 'Еда и напитки', 'interest', ''],
  ['i-art', 'Искусство', 'interest', ''],
  ['i-music', 'Музыка', 'interest', ''],
  ['i-photo', 'Фотография', 'interest', ''],
  ['i-fashion', 'Мода и стиль', 'interest', ''],
  ['i-beauty', 'Красота', 'interest', ''],
  ['i-nature', 'Природа и растения', 'interest', ''],
  ['i-travel', 'Путешествия', 'interest', ''],
  ['i-reading', 'Чтение', 'interest', ''],
  ['i-games', 'Игры и загадки', 'interest', ''],
  ['i-handcraft', 'Рукоделие', 'interest', ''],
  ['i-cinema', 'Кино и сериалы', 'interest', ''],
  ['i-wellness', 'Тело и здоровье', 'interest', 'спорт, йога, SPA'],
];

export const OCCASIONS: [code: string, slug: string, name: string][] = [
  ['a', 'anniversary', 'Годовщина'], ['n', 'new-year', 'Новый год'], ['b', 'birthday', 'День рождения'],
  ['v', 'valentines', 'День святого Валентина'], ['x', 'christmas', 'Рождество'],
  ['c', 'celebration', 'Личный праздник'], ['u', 'just-because', 'Просто так'],
];

export const BUDGETS: [slug: string, label: string, min: number, max: number | null][] = [
  ['under-25', 'До €25', 0, 25], ['25-50', '€25–50', 25, 50], ['50-100', '€50–100', 50, 100],
  ['100-200', '€100–200', 100, 200], ['200-500', '€200–500', 200, 500], ['500-plus', '€500+', 500, null],
];

// Reasons double as attribution: a negative reason says WHICH part of the card was rejected,
// so the engine blames only that group of features instead of the whole card.
export const REASONS: [code: string, polarity: 'negative' | 'positive', label: string][] = [
  ['dislike-look', 'negative', 'Не нравится, как выглядит'],
  ['dislike-material', 'negative', 'Не мой материал'],
  ['not-my-topic', 'negative', 'Не моя тема'],
  ['impractical', 'negative', 'Не пригодится'],
  ['already-have', 'negative', 'Уже есть такое'],
  ['other-negative', 'negative', 'Другое'],
  ['love-look', 'positive', 'Красиво'],
  ['like-idea', 'positive', 'Нравится идея'],
  ['would-use', 'positive', 'Пригодилось бы'],
  ['wanted-similar', 'positive', 'Давно хочется такое'],
  ['want-as-gift', 'positive', 'Хочу в подарок'],
  ['other-positive', 'positive', 'Другое'],
];

export const CATEGORY_PALETTE: Record<string, [string, string]> = {
  jewelry: ['#f6e7d8', '#e9d5f5'], wardrobe: ['#e8e1f5', '#f8edeb'], beauty: ['#fde2e4', '#fad2e1'], home: ['#f1e3d3', '#e2ece9'],
  tech: ['#e3e8f0', '#d9e4f5'], books: ['#e9edc9', '#f4f1de'], hobby: ['#fff1c1', '#ffd8be'], collectibles: ['#dfe7fd', '#f0e6ef'],
  food: ['#ffe5d0', '#f9dcc4'], experiences: ['#d7ecff', '#e2f6ec'], personal: ['#ffd6e0', '#ffe5ec'], together: ['#fbe3e8', '#efe7da'],
};

export const TAG_PALETTE: Record<string, [string, string]> = {
  gold: ['#f8e5b9', '#f1d39a'], silver: ['#eceff3', '#d9dee6'], dark: ['#4a4658', '#6b6280'],
  bright: ['#ffd166', '#ef8fa8'], pastel: ['#fbe4ec', '#e3f0fb'], warm: ['#ffe0c2', '#f7c6a3'],
  cool: ['#d8e9f5', '#d9dcf6'], neutral: ['#efe9e1', '#e2dcd2'],
};
