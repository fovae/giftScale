// Gift concepts that never appear as cards. The recommender scores them against the discovered
// profile, so it can suggest ideas the recipient was never directly asked about.

export interface ConceptDef {
  title: string;
  description: string;
  category: string;
  type: 'product' | 'experience' | 'concept';
  tags: string[];
  priceMin: number;
  priceMax: number;
  gift: number;
  occasions: string; // codes as in seed taxonomy
}

export const CONCEPTS: ConceptDef[] = [
  { title: 'Кольцо с гравировкой внутри', description: 'Простое кольцо, а внутри — слово или дата, известные только вам двоим.', category: 'jewelry', type: 'product', tags: ['minimalist', 'customizable', 'meaningful', 'gold', 'everyday'], priceMin: 80, priceMax: 250, gift: 5, occasions: 'avc' },
  { title: 'Шкатулка-капсула воспоминаний', description: 'Деревянная шкатулка с гравировкой, внутри — записки и мелочи из ваших поездок.', category: 'personal', type: 'product', tags: ['wood', 'sentimental', 'customizable', 'nostalgic', 'personal'], priceMin: 40, priceMax: 100, gift: 5, occasions: 'avnc' },
  { title: 'Уикенд с мастер-классом в другом городе', description: 'Поездка, где главное событие — творческий мастер-класс по интересу.', category: 'experiences', type: 'experience', tags: ['adventurous', 'creative', 'meaningful', 'social', 'i-travel', 'i-handcraft'], priceMin: 250, priceMax: 600, gift: 5, occasions: 'abc' },
  { title: 'Набор «уютный вечер» по личным вкусам', description: 'Плед, свеча, книга и чай — каждый предмет выбран по результатам анализа.', category: 'home', type: 'product', tags: ['cozy', 'relaxing', 'personal', 'warm', 'natural-materials'], priceMin: 60, priceMax: 150, gift: 4, occasions: 'nxbu' },
  { title: 'Индивидуальный заказ у ювелира', description: 'Украшение по эскизу, созданному вместе с мастером.', category: 'jewelry', type: 'experience', tags: ['customizable', 'luxury', 'meaningful', 'artistic', 'elegant'], priceMin: 200, priceMax: 700, gift: 5, occasions: 'avc' },
  { title: 'Подписка на впечатления на год', description: 'Каждый месяц — новое небольшое впечатление: мастер-класс, концерт, дегустация.', category: 'experiences', type: 'concept', tags: ['surprising', 'social', 'adventurous', 'meaningful'], priceMin: 300, priceMax: 900, gift: 5, occasions: 'nbac' },
  { title: 'Персональная фотосессия в стиле', description: 'Фотосессия с образом и локацией по эстетическим предпочтениям.', category: 'experiences', type: 'experience', tags: ['artistic', 'self-care', 'personal', 'elegant', 'i-photo'], priceMin: 150, priceMax: 400, gift: 4, occasions: 'bc' },
  { title: 'Мини-коллекция керамики от одного мастера', description: 'Несколько предметов от одного гончара — начало коллекции.', category: 'collectibles', type: 'concept', tags: ['ceramic', 'collectible', 'artistic', 'minimalist', 'i-handcraft'], priceMin: 80, priceMax: 250, gift: 4, occasions: 'nbxu' },
  { title: 'Ароматическая карта дома', description: 'Разные ароматы для разных комнат: свечи, диффузоры, саше.', category: 'home', type: 'product', tags: ['relaxing', 'cozy', 'decorative', 'self-care'], priceMin: 60, priceMax: 160, gift: 4, occasions: 'nxu' },
  { title: 'Кожаный тревел-набор с инициалами', description: 'Обложка для паспорта, бирка для багажа и органайзер с тиснением.', category: 'wardrobe', type: 'product', tags: ['leather', 'customizable', 'practical', 'portable', 'adventurous', 'i-travel'], priceMin: 60, priceMax: 180, gift: 4, occasions: 'bnxu' },
  { title: 'Ужин-сюрприз дома с живой музыкой', description: 'Частный шеф и музыкант — у вас дома.', category: 'food', type: 'experience', tags: ['romantic', 'luxury', 'surprising', 'cozy', 'i-gastronomy', 'i-music'], priceMin: 300, priceMax: 800, gift: 5, occasions: 'avc' },
  { title: 'Творческий набор под новое хобби', description: 'Всё необходимое, чтобы попробовать хобби, которое ещё не пробовали.', category: 'hobby', type: 'concept', tags: ['creative', 'surprising', 'relaxing'], priceMin: 40, priceMax: 150, gift: 4, occasions: 'nbxu' },
  { title: 'Ретро-вечер: винил, плёнка и старое кино', description: 'Вечер в ностальгической эстетике с пластинками и плёночным фото.', category: 'together', type: 'experience', tags: ['vintage', 'nostalgic', 'cozy', 'romantic', 'i-music', 'i-cinema'], priceMin: 50, priceMax: 200, gift: 4, occasions: 'avu' },
  { title: 'Минималистичный настольный набор', description: 'Блокнот, ручка, подставка — единый спокойный дизайн.', category: 'hobby', type: 'product', tags: ['minimalist', 'practical', 'everyday', 'neutral'], priceMin: 40, priceMax: 120, gift: 3, occasions: 'nbxu' },
  { title: 'SPA-ритуал дома своими руками', description: 'Подготовленный вечер: ванна, маски, музыка, халат — всё организовано заранее.', category: 'beauty', type: 'experience', tags: ['self-care', 'relaxing', 'romantic', 'cozy', 'i-wellness'], priceMin: 30, priceMax: 100, gift: 4, occasions: 'vau' },
  { title: 'Поход с ночёвкой и фотографом', description: 'Красивый маршрут, ночёвка на природе и фото на память.', category: 'experiences', type: 'experience', tags: ['active', 'adventurous', 'meaningful', 'i-nature', 'i-photo'], priceMin: 150, priceMax: 400, gift: 4, occasions: 'bc' },
  { title: 'Книга с личными пометками', description: 'Любимая книга дарящего с заметками на полях.', category: 'books', type: 'product', tags: ['personal', 'intellectual', 'sentimental', 'i-reading'], priceMin: 15, priceMax: 40, gift: 4, occasions: 'avu' },
  { title: 'Яркая арт-вещь от молодого художника', description: 'Смелый объект или принт, который становится акцентом в доме.', category: 'home', type: 'product', tags: ['bright', 'artistic', 'playful', 'decorative', 'i-art'], priceMin: 60, priceMax: 250, gift: 3, occasions: 'bu' },
];
