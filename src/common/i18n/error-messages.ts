import type { Locale } from './locale';

// Turkmen and Russian for every error message the API sends. Code keeps throwing plain English
// (`throw new NotFoundException('Order not found')`); HttpExceptionFilter translates the message for
// the caller's Accept-Language. error-messages.spec.ts fails when a thrown message has no entry here.
type Text = { tk: string; ru: string };
type Rule = [RegExp, (match: RegExpMatchArray) => Text];

const EXACT: Record<string, Text> = {
  // Auth and access
  'Invalid credentials': {
    tk: 'Ulanyjy ady ýa-da açar sözi nädogry.',
    ru: 'Неверное имя пользователя или пароль.',
  },
  'Invalid token': {
    tk: 'Sessiýanyň möhleti gutardy. Gaýtadan giriň.',
    ru: 'Сеанс истёк. Войдите снова.',
  },
  'Refresh token expired or already used': {
    tk: 'Sessiýanyň möhleti gutardy. Gaýtadan giriň.',
    ru: 'Сеанс истёк. Войдите снова.',
  },
  'Credentials changed; try again': {
    tk: 'Hasap maglumatlary üýtgedi; gaýtadan synanyşyň.',
    ru: 'Данные входа изменились; попробуйте снова.',
  },
  'Account unavailable': {
    tk: 'Hasap elýeterli däl.',
    ru: 'Аккаунт недоступен.',
  },
  'Access denied': { tk: 'Rugsat ýok.', ru: 'Доступ запрещён.' },
  'You do not own this shop': {
    tk: 'Bu dükan size degişli däl.',
    ru: 'Этот магазин вам не принадлежит.',
  },
  'Too many login attempts': {
    tk: 'Giriş synanyşyklary gaty köp. Biraz garaşyň.',
    ru: 'Слишком много попыток входа. Подождите немного.',
  },
  'Try again later': {
    tk: 'Soňra gaýtadan synanyşyň.',
    ru: 'Попробуйте позже.',
  },
  Unauthorized: { tk: 'Giriş talap edilýär.', ru: 'Требуется вход.' },
  'Forbidden resource': { tk: 'Rugsat ýok.', ru: 'Доступ запрещён.' },
  Forbidden: { tk: 'Rugsat ýok.', ru: 'Доступ запрещён.' },
  'Not Found': { tk: 'Tapylmady.', ru: 'Не найдено.' },
  'Bad Request': { tk: 'Haýyş nädogry.', ru: 'Некорректный запрос.' },
  'Internal server error': {
    tk: 'Biziň tarapymyzda näsazlyk ýüze çykdy. Gaýtadan synanyşyň.',
    ru: 'Что-то пошло не так на нашей стороне. Попробуйте снова.',
  },
  'Too Many Requests': {
    tk: 'Haýyşlar gaty köp. Biraz garaşyp, gaýtadan synanyşyň.',
    ru: 'Слишком много запросов. Подождите и попробуйте снова.',
  },
  'ThrottlerException: Too Many Requests': {
    tk: 'Haýyşlar gaty köp. Biraz garaşyp, gaýtadan synanyşyň.',
    ru: 'Слишком много запросов. Подождите и попробуйте снова.',
  },
  'Payload Too Large': { tk: 'Faýl gaty uly.', ru: 'Файл слишком большой.' },
  'File too large': { tk: 'Faýl gaty uly.', ru: 'Файл слишком большой.' },
  'Unexpected field': {
    tk: 'Garaşylmadyk faýl meýdany.',
    ru: 'Неожиданное поле файла.',
  },
  'Validation failed (numeric string is expected)': {
    tk: 'San garaşylýar.',
    ru: 'Ожидается число.',
  },
  // Cart
  'X-Cart-Request: 1 is required': {
    tk: 'Haýyş ret edildi. Sahypany täzeläň.',
    ru: 'Запрос отклонён. Обновите страницу.',
  },
  'Origin is not allowed': {
    tk: 'Bu çeşmeden haýyşa rugsat ýok.',
    ru: 'Запросы с этого источника запрещены.',
  },
  'Cross-site cart writes are not allowed': {
    tk: 'Başga saýtdan sebedi üýtgetmek gadagan.',
    ru: 'Изменение корзины с другого сайта запрещено.',
  },
  'Too many cart requests': {
    tk: 'Sebede haýyşlar gaty köp. Biraz garaşyň.',
    ru: 'Слишком много запросов к корзине. Подождите немного.',
  },
  'Cart item not found': {
    tk: 'Sebetdäki haryt tapylmady.',
    ru: 'Товар в корзине не найден.',
  },
  'Cart not found or expired': {
    tk: 'Sebet tapylmady ýa-da möhleti gutardy.',
    ru: 'Корзина не найдена или устарела.',
  },
  'Cart is empty': { tk: 'Sebet boş.', ru: 'Корзина пуста.' },
  'Could not update cart': {
    tk: 'Sebedi täzeläp bolmady.',
    ru: 'Не удалось обновить корзину.',
  },
  'Cart changed concurrently; reload and try again': {
    tk: 'Sebet şol bir wagtda üýtgedildi; täzeläp, gaýtadan synanyşyň.',
    ru: 'Корзина изменилась; обновите страницу и попробуйте снова.',
  },
  'Each variant must have between 1 and 99 bottles': {
    tk: 'Her göwrümden 1-den 99-a çenli çüýşe bolmaly.',
    ru: 'Каждого объёма должно быть от 1 до 99 флаконов.',
  },
  'A selected size no longer exists; refresh the cart': {
    tk: 'Saýlanan göwrüm indi ýok; sebedi täzeläň.',
    ru: 'Выбранного объёма больше нет; обновите корзину.',
  },
  'Not enough perfume available or product no longer for sale': {
    tk: 'Atyr ýeterlik däl ýa-da haryt indi satylmaýar.',
    ru: 'Недостаточно аромата или товар больше не продаётся.',
  },
  'Insufficient stock or stock limit exceeded': {
    tk: 'Ammarda ýeterlik mukdar ýok.',
    ru: 'Недостаточно товара на складе.',
  },
  // Orders
  'Order not found': { tk: 'Sargyt tapylmady.', ru: 'Заказ не найден.' },
  'Valid orderId is required': {
    tk: 'Dogry sargyt belgisi gerek.',
    ru: 'Нужен корректный номер заказа.',
  },
  'Could not process order': {
    tk: 'Sargydy işläp bolmady.',
    ru: 'Не удалось обработать заказ.',
  },
  'This gift wrapping is no longer available': {
    tk: 'Bu sowgat gaplamasy indi elýeterli däl.',
    ru: 'Эта подарочная упаковка больше недоступна.',
  },
  'Delivery fee can only be changed on delivery orders': {
    tk: 'Eltip bermegiň bahasyny diňe eltip berilýän sargytlarda üýtgedip bolýar.',
    ru: 'Стоимость доставки можно менять только у заказов с доставкой.',
  },
  'Cannot change delivery fee on a finished order': {
    tk: 'Tamamlanan sargydyň eltip bermek bahasyny üýtgedip bolmaýar.',
    ru: 'Нельзя изменить стоимость доставки у завершённого заказа.',
  },
  'Cannot move a confirmed order back to pending': {
    tk: 'Tassyklanan sargydy garaşylýan ýagdaýa gaýtaryp bolmaýar.',
    ru: 'Подтверждённый заказ нельзя вернуть в ожидание.',
  },
  'Order changed concurrently; reload and try again': {
    tk: 'Sargyt şol bir wagtda üýtgedildi; täzeläp, gaýtadan synanyşyň.',
    ru: 'Заказ изменился; обновите страницу и попробуйте снова.',
  },
  'Only pending orders can be modified': {
    tk: 'Diňe tassyklanmadyk sargytlary üýtgedip bolýar.',
    ru: 'Изменять можно только неподтверждённые заказы.',
  },
  'Only pending orders can be cancelled': {
    tk: 'Diňe tassyklanmadyk sargytlary ýatyryp bolýar.',
    ru: 'Отменить можно только неподтверждённые заказы.',
  },
  'Delivery address is required': {
    tk: 'Eltip bermek üçin salgyny giriziň.',
    ru: 'Укажите адрес доставки.',
  },
  'phone must be a valid phone number': {
    tk: 'Dogry telefon belgisini giriziň.',
    ru: 'Укажите корректный номер телефона.',
  },
  // Catalogue
  'Product not found': { tk: 'Haryt tapylmady.', ru: 'Товар не найден.' },
  'Parent category not found': {
    tk: 'Esasy kategoriýa tapylmady.',
    ru: 'Родительская категория не найдена.',
  },
  'Category or shop not found!': {
    tk: 'Kategoriýa ýa-da dükan tapylmady.',
    ru: 'Категория или магазин не найдены.',
  },
  'Category cannot be its own parent!': {
    tk: 'Kategoriýa öz-özüniň esasy kategoriýasy bolup bilmez.',
    ru: 'Категория не может быть родителем самой себе.',
  },
  'Category hierarchy cannot contain a cycle': {
    tk: 'Kategoriýalaryň gurluşy aýlaw emele getirip bilmez.',
    ru: 'Иерархия категорий не может быть циклической.',
  },
  'One or more products do not exist': {
    tk: 'Harytlaryň biri ýa-da birnäçesi ýok.',
    ru: 'Один или несколько товаров не существуют.',
  },
  'Duplicate slug, sku or ml value!': {
    tk: 'Slug, SKU ýa-da ml bahasy gaýtalanýar.',
    ru: 'Slug, артикул или объём повторяются.',
  },
  'Product with this slug, sku or duplicate ml already exists!': {
    tk: 'Şeýle slug, SKU ýa-da ml bahasy bolan haryt eýýäm bar.',
    ru: 'Товар с таким slug, артикулом или объёмом уже существует.',
  },
  'A product must have at least one variant': {
    tk: 'Harydyň azyndan bir göwrümi bolmaly.',
    ru: 'У товара должен быть хотя бы один объём.',
  },
  'Discount end date must be after start date': {
    tk: 'Arzanladyşyň gutarýan wagty başlanýan wagtyndan soň bolmaly.',
    ru: 'Дата окончания скидки должна быть позже даты начала.',
  },
  'Discount dates require a discount percentage': {
    tk: 'Arzanladyş seneleri üçin arzanladyş göterimi görkezilmeli.',
    ru: 'Для указания сроков скидки нужно задать процент скидки.',
  },
  'Every variant must belong to this product': {
    tk: 'Ähli göwrümler şu haryda degişli bolmaly.',
    ru: 'Все объёмы должны относиться к этому товару.',
  },
  'imageIds must include every image of the product exactly once': {
    tk: 'Harydyň her suraty sanawda diňe bir gezek bolmaly.',
    ru: 'Каждое фото товара должно быть в списке ровно один раз.',
  },
  'Invalid millilitres': {
    tk: 'Millilitr nädogry.',
    ru: 'Неверное количество миллилитров.',
  },
  'Invalid total millilitres': {
    tk: 'Umumy millilitr nädogry.',
    ru: 'Неверный общий объём в миллилитрах.',
  },
  'Refill and return must add millilitres': {
    tk: 'Doldurmak we gaýtarmak millilitr goşmaly.',
    ru: 'Пополнение и возврат должны добавлять миллилитры.',
  },
  'note must explain the stock movement': {
    tk: 'Ammar hereketiniň sebäbini bellikde düşündiriň.',
    ru: 'Укажите в комментарии причину движения остатка.',
  },
  'Sale and spillage must remove millilitres': {
    tk: 'Satuw we dökülme millilitr aýyrmaly.',
    ru: 'Продажа и пролив должны списывать миллилитры.',
  },
  // LINK_MESSAGE in home.dto.ts (a constant, so the coverage scan cannot see it).
  'linkUrl must be a site path starting with "/" or an http(s) URL': {
    tk: 'Salgy "/" bilen başlanýan saýt ýoly ýa-da http(s) salgysy bolmaly.',
    ru: 'Ссылка должна быть путём на сайте, начинающимся с «/», или адресом http(s).',
  },
  'slug must contain only lowercase letters, numbers and hyphens': {
    tk: 'Slug diňe kiçi harplardan, sanlardan we defislerden ybarat bolmaly.',
    ru: 'Slug может содержать только строчные буквы, цифры и дефисы.',
  },
  // Images and landing page
  'Attach at least one image': {
    tk: 'Azyndan bir surat goşuň.',
    ru: 'Прикрепите хотя бы одно изображение.',
  },
  'Attach an image in the "image" field': {
    tk: 'Surat goşuň.',
    ru: 'Прикрепите изображение.',
  },
  'There is no image in this slot': {
    tk: 'Bu ýerde surat ýok.',
    ru: 'Здесь нет изображения.',
  },
  'One or more sections do not exist': {
    tk: 'Bölümleriň biri ýa-da birnäçesi ýok.',
    ru: 'Один или несколько разделов не существуют.',
  },
  'ids must only contain items of this section': {
    tk: 'Sanawda diňe şu bölümiň elementleri bolmaly.',
    ru: 'Список должен содержать только элементы этого раздела.',
  },
  'Set STOREFRONT_URL to publish the sitemap': {
    tk: 'Saýt kartasyny çap etmek üçin STOREFRONT_URL sazlamaly.',
    ru: 'Чтобы опубликовать карту сайта, задайте STOREFRONT_URL.',
  },
  // Shops in the back office
  'shopId is required': {
    tk: 'Dükany saýlaň.',
    ru: 'Выберите магазин.',
  },
  'Shop not found': { tk: 'Dükan tapylmady.', ru: 'Магазин не найден.' },
  // Suppliers and invoices
  'Supplier not found': {
    tk: 'Üpjün ediji tapylmady.',
    ru: 'Поставщик не найден.',
  },
  'Invoice not found': {
    tk: 'Faktura tapylmady.',
    ru: 'Накладная не найдена.',
  },
  'Invoice changed concurrently; reload and try again': {
    tk: 'Faktura şol bir wagtda üýtgedildi; täzeläp, gaýtadan synanyşyň.',
    ru: 'Накладная изменилась; обновите страницу и попробуйте снова.',
  },
  'The supplier must belong to the invoice shop': {
    tk: 'Üpjün ediji fakturanyň dükanyna degişli bolmaly.',
    ru: 'Поставщик должен относиться к магазину накладной.',
  },
  'Every product must belong to the invoice shop': {
    tk: 'Ähli harytlar fakturanyň dükanyna degişli bolmaly.',
    ru: 'Все товары должны относиться к магазину накладной.',
  },
  'Only draft invoices can be changed': {
    tk: 'Diňe garalama fakturany üýtgedip bolýar.',
    ru: 'Изменять можно только черновик накладной.',
  },
  'Only posted invoices can be cancelled': {
    tk: 'Diňe geçirilen fakturany ýatyryp bolýar.',
    ru: 'Отменить можно только проведённую накладную.',
  },
  'Only posted invoices can be paid': {
    tk: 'Diňe geçirilen faktura üçin töläp bolýar.',
    ru: 'Оплатить можно только проведённую накладную.',
  },
  'Only posted invoices can be returned': {
    tk: 'Diňe geçirilen fakturadan yzyna gaýtaryp bolýar.',
    ru: 'Вернуть можно только товар по проведённой накладной.',
  },
  'Void the payments of this invoice first': {
    tk: 'Ilki bu fakturanyň tölegleri ýatyryň.',
    ru: 'Сначала аннулируйте оплаты этой накладной.',
  },
  'Cancel the returns of this invoice first': {
    tk: 'Ilki bu fakturanyň gaýtarmalaryny ýatyryň.',
    ru: 'Сначала отмените возвраты по этой накладной.',
  },
  // Stock cost
  'Stock changed concurrently; reload and try again': {
    tk: 'Ammar şol bir wagtda üýtgedildi; täzeläp, gaýtadan synanyşyň.',
    ru: 'Остаток изменился; обновите страницу и попробуйте снова.',
  },
  'Only stock with no recorded cost can be revalued': {
    tk: 'Diňe özüne düşýän bahasy ýazylmadyk ammary bahalandyryp bolýar.',
    ru: 'Переоценить можно только остаток без учтённой себестоимости.',
  },
  // Cash registers, payments and expenses
  'Cash register not found': {
    tk: 'Kassa tapylmady.',
    ru: 'Касса не найдена.',
  },
  'Cash register changed concurrently; reload and try again': {
    tk: 'Kassa şol bir wagtda üýtgedildi; täzeläp, gaýtadan synanyşyň.',
    ru: 'Касса изменилась; обновите страницу и попробуйте снова.',
  },
  'Empty the cash register before deactivating it': {
    tk: 'Kassany öçürmezden öň ony boşadyň.',
    ru: 'Перед отключением кассы выведите из неё все деньги.',
  },
  'Not enough money in the cash register': {
    tk: 'Kassada ýeterlik pul ýok.',
    ru: 'В кассе недостаточно денег.',
  },
  'Payment not found': { tk: 'Töleg tapylmady.', ru: 'Платёж не найден.' },
  'Payment changed concurrently; reload and try again': {
    tk: 'Töleg şol bir wagtda üýtgedildi; täzeläp, gaýtadan synanyşyň.',
    ru: 'Платёж изменился; обновите страницу и попробуйте снова.',
  },
  'Choose exactly one of orderId, invoiceId or returnId': {
    tk: 'Sargyt, faktura ýa-da gaýtarma — diňe birini saýlaň.',
    ru: 'Выберите ровно одно: заказ, накладную или возврат.',
  },
  'Payments are accepted only on confirmed or completed orders': {
    tk: 'Töleg diňe tassyklanan ýa-da tamamlanan sargytlar üçin kabul edilýär.',
    ru: 'Оплата принимается только по подтверждённым или выполненным заказам.',
  },
  'Payment is more than what is owed': {
    tk: 'Töleg bergiden köp.',
    ru: 'Платёж больше суммы долга.',
  },
  'Payment is more than the supplier is owed': {
    tk: 'Töleg üpjün edijä bolan bergiden köp.',
    ru: 'Платёж больше долга перед поставщиком.',
  },
  'Choose posted invoices of this supplier': {
    tk: 'Bu üpjün edijiniň geçirilen fakturalaryny saýlaň.',
    ru: 'Выберите проведённые накладные этого поставщика.',
  },
  'Payment is already voided': {
    tk: 'Töleg eýýäm ýatyryldy.',
    ru: 'Платёж уже аннулирован.',
  },
  'Void the payments of this order first': {
    tk: 'Ilki bu sargydyň tölegleri ýatyryň.',
    ru: 'Сначала аннулируйте оплаты этого заказа.',
  },
  'The new total is less than what was already paid': {
    tk: 'Täze jemi eýýäm tölenen puldan az.',
    ru: 'Новая сумма меньше уже оплаченной.',
  },
  'Expense category not found': {
    tk: 'Çykdajy kategoriýasy tapylmady.',
    ru: 'Категория расходов не найдена.',
  },
  'Expense not found': { tk: 'Çykdajy tapylmady.', ru: 'Расход не найден.' },
  'Expense changed concurrently; reload and try again': {
    tk: 'Çykdajy şol bir wagtda üýtgedildi; täzeläp, gaýtadan synanyşyň.',
    ru: 'Расход изменился; обновите страницу и попробуйте снова.',
  },
  'Expense is already voided': {
    tk: 'Çykdajy eýýäm ýatyryldy.',
    ru: 'Расход уже аннулирован.',
  },
  // Returns
  'Return not found': { tk: 'Gaýtarma tapylmady.', ru: 'Возврат не найден.' },
  'Return changed concurrently; reload and try again': {
    tk: 'Gaýtarma şol bir wagtda üýtgedildi; täzeläp, gaýtadan synanyşyň.',
    ru: 'Возврат изменился; обновите страницу и попробуйте снова.',
  },
  'Choose exactly one of orderId or invoiceId': {
    tk: 'Sargyt ýa-da faktura — diňe birini saýlaň.',
    ru: 'Выберите ровно одно: заказ или накладную.',
  },
  'Only completed orders can be returned': {
    tk: 'Diňe tamamlanan sargydy yzyna gaýtaryp bolýar.',
    ru: 'Вернуть можно только выполненный заказ.',
  },
  'Every return line must belong to the returned document': {
    tk: 'Gaýtarmanyň her setiri gaýtarylýan resminama degişli bolmaly.',
    ru: 'Каждая строка возврата должна относиться к возвращаемому документу.',
  },
  'A line can appear only once in a return': {
    tk: 'Bir setir gaýtarmada diňe bir gezek bolup biler.',
    ru: 'Строка может встречаться в возврате только один раз.',
  },
  'Cannot return more than what is left on the line': {
    tk: 'Setirde galandan köp gaýtaryp bolmaýar.',
    ru: 'Нельзя вернуть больше, чем осталось по строке.',
  },
  'A return must be worth more than zero': {
    tk: 'Gaýtarmanyň jemi noldan köp bolmaly.',
    ru: 'Сумма возврата должна быть больше нуля.',
  },
  'Refund is more than can be given back': {
    tk: 'Yzyna berilýän pul mümkin bolandan köp.',
    ru: 'Сумма возврата денег больше допустимой.',
  },
  'Cancelled returns cannot be refunded': {
    tk: 'Ýatyrylan gaýtarma üçin pul yzyna berilmeýär.',
    ru: 'По отменённому возврату деньги не возвращаются.',
  },
  'Return is already cancelled': {
    tk: 'Gaýtarma eýýäm ýatyryldy.',
    ru: 'Возврат уже отменён.',
  },
  'Void the refunds of this return first': {
    tk: 'Ilki bu gaýtarmanyň yzyna berlen pullaryny ýatyryň.',
    ru: 'Сначала аннулируйте выплаты по этому возврату.',
  },
  // Database (PrismaExceptionFilter)
  'A record with these unique values already exists': {
    tk: 'Şeýle maglumatly ýazgy eýýäm bar.',
    ru: 'Запись с такими данными уже существует.',
  },
  'Record not found': { tk: 'Ýazgy tapylmady.', ru: 'Запись не найдена.' },
  'Related record missing or still in use': {
    tk: 'Baglanyşykly ýazgy ýok ýa-da henizem ulanylýar.',
    ru: 'Связанная запись отсутствует или ещё используется.',
  },
  'Concurrent change detected; retry the request': {
    tk: 'Maglumatlar şol bir wagtda üýtgedildi; gaýtadan synanyşyň.',
    ru: 'Данные изменились одновременно; повторите запрос.',
  },
};

// Entity names in "X with id:N not found!"; ru carries the past participle's ending (не найден/а).
const ENTITIES: Record<string, { tk: string; ru: string; ruEnd: string }> = {
  Shop: { tk: 'dükan', ru: 'Магазин', ruEnd: '' },
  Product: { tk: 'haryt', ru: 'Товар', ruEnd: '' },
  User: { tk: 'ulanyjy', ru: 'Пользователь', ruEnd: '' },
  Category: { tk: 'kategoriýa', ru: 'Категория', ruEnd: 'а' },
  'Parent category': {
    tk: 'esasy kategoriýa',
    ru: 'Родительская категория',
    ruEnd: 'а',
  },
  Order: { tk: 'sargyt', ru: 'Заказ', ruEnd: '' },
  Section: { tk: 'bölüm', ru: 'Раздел', ruEnd: '' },
  Item: { tk: 'element', ru: 'Элемент', ruEnd: '' },
  Collection: { tk: 'kolleksiýa', ru: 'Коллекция', ruEnd: 'а' },
  'Gift package': {
    tk: 'sowgat gaplamasy',
    ru: 'Подарочная упаковка',
    ruEnd: 'а',
  },
};
const ENTITY = Object.keys(ENTITIES).join('|');

const ORDER_STATES: Record<string, Text> = {
  pending: { tk: 'garaşylýan', ru: 'ожидающего' },
  confirmed: { tk: 'tassyklanan', ru: 'подтверждённого' },
  completed: { tk: 'tamamlanan', ru: 'выполненного' },
  cancelled: { tk: 'ýatyrylan', ru: 'отменённого' },
};

// Readable names for request fields in validation messages; unknown fields keep their API name.
const FIELDS: Record<string, Text> = {
  fullName: { tk: 'Doly at', ru: 'Полное имя' },
  username: { tk: 'Ulanyjy ady', ru: 'Имя пользователя' },
  password: { tk: 'Açar sözi', ru: 'Пароль' },
  newPassword: { tk: 'Täze açar sözi', ru: 'Новый пароль' },
  currentPassword: { tk: 'Häzirki açar sözi', ru: 'Текущий пароль' },
  email: { tk: 'E-poçta', ru: 'E-mail' },
  phone: { tk: 'Telefon belgisi', ru: 'Номер телефона' },
  address: { tk: 'Salgy', ru: 'Адрес' },
  note: { tk: 'Bellik', ru: 'Комментарий' },
  giftRecipient: { tk: 'Alyjynyň ady', ru: 'Имя получателя' },
  giftMessage: { tk: 'Kart üçin ýazgy', ru: 'Текст открытки' },
  giftPackageId: { tk: 'Sowgat gaplamasy', ru: 'Подарочная упаковка' },
  fulfillmentType: { tk: 'Almak usuly', ru: 'Способ получения' },
  name: { tk: 'Ady', ru: 'Название' },
  description: { tk: 'Beýany', ru: 'Описание' },
  brand: { tk: 'Öndüriji', ru: 'Бренд' },
  slug: { tk: 'Slug', ru: 'Slug' },
  sku: { tk: 'SKU', ru: 'Артикул' },
  price: { tk: 'Baha', ru: 'Цена' },
  ml: { tk: 'Göwrüm (ml)', ru: 'Объём (мл)' },
  stockMl: { tk: 'Ammardaky mukdar (ml)', ru: 'Остаток (мл)' },
  deltaMl: { tk: 'Üýtgeme (ml)', ru: 'Изменение (мл)' },
  quantity: { tk: 'Mukdar', ru: 'Количество' },
  variants: { tk: 'Göwrümler', ru: 'Объёмы' },
  categoryId: { tk: 'Kategoriýa', ru: 'Категория' },
  collectionId: { tk: 'Kolleksiýa', ru: 'Коллекция' },
  parentId: { tk: 'Esasy kategoriýa', ru: 'Родительская категория' },
  shopId: { tk: 'Dükan', ru: 'Магазин' },
  deliveryFee: { tk: 'Eltip bermegiň bahasy', ru: 'Стоимость доставки' },
  status: { tk: 'Ýagdaýy', ru: 'Статус' },
  position: { tk: 'Orny', ru: 'Позиция' },
  isActive: { tk: 'Işjeňligi', ru: 'Активность' },
  productIds: { tk: 'Harytlar', ru: 'Товары' },
  imageIds: { tk: 'Suratlar', ru: 'Фотографии' },
  title: { tk: 'Sözbaşy', ru: 'Заголовок' },
  eyebrow: { tk: 'Üst ýazgy', ru: 'Надзаголовок' },
  body: { tk: 'Tekst', ru: 'Текст' },
  text: { tk: 'Tekst', ru: 'Текст' },
  linkUrl: { tk: 'Salgy (URL)', ru: 'Ссылка' },
  linkLabel: { tk: 'Salgynyň ýazgysy', ru: 'Текст ссылки' },
  type: { tk: 'Görnüşi', ru: 'Тип' },
  q: { tk: 'Gözleg', ru: 'Поиск' },
  sort: { tk: 'Tertip', ru: 'Сортировка' },
  discountPercent: { tk: 'Arzanladyş (%)', ru: 'Скидка (%)' },
  discountStartsAt: {
    tk: 'Arzanladyşyň başlanýan wagty',
    ru: 'Начало скидки',
  },
  discountEndsAt: {
    tk: 'Arzanladyşyň gutarýan wagty',
    ru: 'Окончание скидки',
  },
  onSale: { tk: 'Arzanladyşly', ru: 'Со скидкой' },
  supplierId: { tk: 'Üpjün ediji', ru: 'Поставщик' },
  invoiceId: { tk: 'Faktura', ru: 'Накладная' },
  orderId: { tk: 'Sargyt', ru: 'Заказ' },
  returnId: { tk: 'Gaýtarma', ru: 'Возврат' },
  productId: { tk: 'Haryt', ru: 'Товар' },
  orderItemId: { tk: 'Sargydyň setiri', ru: 'Строка заказа' },
  invoiceItemId: { tk: 'Fakturanyň setiri', ru: 'Строка накладной' },
  invoiceIds: { tk: 'Fakturalar', ru: 'Накладные' },
  quantityMl: { tk: 'Mukdar (ml)', ru: 'Количество (мл)' },
  pricePerMl: { tk: '1 ml bahasy', ru: 'Цена за 1 мл' },
  amount: { tk: 'Möçber', ru: 'Сумма' },
  items: { tk: 'Setirler', ru: 'Строки' },
  lines: { tk: 'Setirler', ru: 'Строки' },
  expenses: { tk: 'Çykdajylar', ru: 'Расходы' },
  cashRegisterId: { tk: 'Kassa', ru: 'Касса' },
  openingBalance: { tk: 'Başlangyç galyndy', ru: 'Начальный остаток' },
  reason: { tk: 'Sebäp', ru: 'Причина' },
  restock: { tk: 'Ammara gaýtarmak', ru: 'Вернуть на склад' },
  refund: { tk: 'Pul yzyna bermek', ru: 'Возврат денег' },
  side: { tk: 'Tarap', ru: 'Сторона' },
  dateFrom: { tk: 'Başlangyç sene', ru: 'Дата с' },
  dateTo: { tk: 'Soňky sene', ru: 'Дата по' },
};

function field(path: string, locale: 'tk' | 'ru') {
  const key = path
    .replace(/^each value in /, '')
    .split('.')
    .filter((part) => !/^\d+$/.test(part))
    .pop()!;
  const base = key.replace(/(Tk|Ru)$/, '');
  const label = FIELDS[key]?.[locale] ?? FIELDS[base]?.[locale] ?? key;
  if (base === key) return label;
  return `${label} (${key.endsWith('Tk') ? 'TM' : 'RU'})`;
}

// class-validator's default messages, with the property path captured first.
function validation(
  make: (path: string, args: string[], locale: 'tk' | 'ru') => string,
): (match: RegExpMatchArray) => Text {
  return (match) => {
    const [, path, ...args] = match;
    return { tk: make(path, args, 'tk'), ru: make(path, args, 'ru') };
  };
}
const tr = (locale: 'tk' | 'ru', tk: string, ru: string) =>
  locale === 'tk' ? tk : ru;

const RULES: Rule[] = [
  [
    new RegExp(`^(${ENTITY}) with id:(.+) not found!$`),
    ([, entity, id]) => ({
      tk: `${id} belgili ${ENTITIES[entity].tk} tapylmady.`,
      ru: `${ENTITIES[entity].ru} с id ${id} не найден${ENTITIES[entity].ruEnd}.`,
    }),
  ],
  [
    /^(Product|Collection|Category) "(.+)" not found!$/,
    ([, entity, slug]) => ({
      tk: `“${slug}” atly ${ENTITIES[entity].tk} tapylmady.`,
      ru: `${ENTITIES[entity].ru} «${slug}» не найден${ENTITIES[entity].ruEnd}.`,
    }),
  ],
  [
    /^Product with id:(.+) or one of its variants not found!$/,
    ([, id]) => ({
      tk: `${id} belgili haryt ýa-da onuň göwrümleriniň biri tapylmady.`,
      ru: `Товар с id ${id} или один из его объёмов не найден.`,
    }),
  ],
  [
    /^Image with id:(.+) not found on product with id:(.+)!$/,
    ([, image, product]) => ({
      tk: `${product} belgili harytda ${image} belgili surat tapylmady.`,
      ru: `Фото с id ${image} не найдено у товара с id ${product}.`,
    }),
  ],
  [
    /^A cart can contain at most (\d+) variants$/,
    ([, n]) => ({
      tk: `Sebetde iň köp ${n} dürli göwrüm bolup biler.`,
      ru: `В корзине может быть не более ${n} позиций.`,
    }),
  ],
  [
    /^A product can have at most (\d+) images$/,
    ([, n]) => ({
      tk: `Harydyň iň köp ${n} suraty bolup biler.`,
      ru: `У товара может быть не более ${n} фото.`,
    }),
  ],
  [
    /^(.+) must be a JPEG, PNG, WebP or AVIF image$/,
    ([, file]) => ({
      tk: `${file} JPEG, PNG, WebP ýa-da AVIF suraty bolmaly.`,
      ru: `Файл ${file} должен быть изображением JPEG, PNG, WebP или AVIF.`,
    }),
  ],
  [
    /^Cannot change status of a (\S+) order$/,
    ([, state]) => {
      const word = ORDER_STATES[state];
      return word
        ? {
            tk: `${word.tk[0].toUpperCase()}${word.tk.slice(1)} sargydyň ýagdaýyny üýtgedip bolmaýar.`,
            ru: `Нельзя изменить статус ${word.ru} заказа.`,
          }
        : {
            tk: 'Bu sargydyň ýagdaýyny üýtgedip bolmaýar.',
            ru: 'Статус этого заказа изменить нельзя.',
          };
    },
  ],
  [
    /^Cannot (GET|POST|PUT|PATCH|DELETE|HEAD|OPTIONS) .+$/,
    () => ({ tk: 'Tapylmady.', ru: 'Не найдено.' }),
  ],
  // Validation (class-validator defaults)
  [
    /^property (.+) should not exist$/,
    validation((p, _, l) =>
      tr(l, `“${p}” meýdany garaşylmaýar.`, `Поле «${p}» не ожидается.`),
    ),
  ],
  [
    /^(.+) should not be empty$/,
    validation((p, _, l) =>
      tr(
        l,
        `${field(p, l)} boş bolmaly däl.`,
        `Поле «${field(p, l)}» не должно быть пустым.`,
      ),
    ),
  ],
  [
    /^(.+) must be a string$/,
    validation((p, _, l) =>
      tr(
        l,
        `${field(p, l)} tekst bolmaly.`,
        `Поле «${field(p, l)}» должно быть строкой.`,
      ),
    ),
  ],
  [
    /^(.+) must be shorter than or equal to (\d+) characters$/,
    validation((p, [n], l) =>
      tr(
        l,
        `${field(p, l)} iň köp ${n} belgiden ybarat bolmaly.`,
        `Поле «${field(p, l)}» должно содержать не более ${n} символов.`,
      ),
    ),
  ],
  [
    /^(.+) must be longer than or equal to (\d+) characters$/,
    validation((p, [n], l) =>
      tr(
        l,
        `${field(p, l)} azyndan ${n} belgiden ybarat bolmaly.`,
        `Поле «${field(p, l)}» должно содержать не менее ${n} символов.`,
      ),
    ),
  ],
  [
    /^(.+) must be an integer number$/,
    validation((p, _, l) =>
      tr(
        l,
        `${field(p, l)} bitin san bolmaly.`,
        `Поле «${field(p, l)}» должно быть целым числом.`,
      ),
    ),
  ],
  [
    /^(.+) must not be less than (.+)$/,
    validation((p, [n], l) =>
      tr(
        l,
        `${field(p, l)} iň az ${n} bolmaly.`,
        `Поле «${field(p, l)}» должно быть не меньше ${n}.`,
      ),
    ),
  ],
  [
    /^(.+) must not be greater than (.+)$/,
    validation((p, [n], l) =>
      tr(
        l,
        `${field(p, l)} iň köp ${n} bolmaly.`,
        `Поле «${field(p, l)}» должно быть не больше ${n}.`,
      ),
    ),
  ],
  [
    /^(.+) must be a positive number$/,
    validation((p, _, l) =>
      tr(
        l,
        `${field(p, l)} noldan uly bolmaly.`,
        `Поле «${field(p, l)}» должно быть положительным числом.`,
      ),
    ),
  ],
  [
    /^(.+) must be a number conforming to the specified constraints$/,
    validation((p, _, l) =>
      tr(
        l,
        `${field(p, l)} san bolmaly.`,
        `Поле «${field(p, l)}» должно быть числом.`,
      ),
    ),
  ],
  [
    /^(.+) must match .+ regular expression$/,
    validation((p, _, l) =>
      tr(
        l,
        `${field(p, l)} nädogry görnüşde.`,
        `Поле «${field(p, l)}» имеет неверный формат.`,
      ),
    ),
  ],
  [
    /^(.+) must be an array$/,
    validation((p, _, l) =>
      tr(
        l,
        `${field(p, l)} sanaw bolmaly.`,
        `Поле «${field(p, l)}» должно быть списком.`,
      ),
    ),
  ],
  [
    /^(.+) must contain no more than (\d+) elements$/,
    validation((p, [n], l) =>
      tr(
        l,
        `${field(p, l)} iň köp ${n} elementden ybarat bolmaly.`,
        `Поле «${field(p, l)}» должно содержать не более ${n} элементов.`,
      ),
    ),
  ],
  [
    /^(.+) must contain at least (\d+) elements$/,
    validation((p, [n], l) =>
      tr(
        l,
        `${field(p, l)} azyndan ${n} elementden ybarat bolmaly.`,
        `Поле «${field(p, l)}» должно содержать не менее ${n} элементов.`,
      ),
    ),
  ],
  [
    /^(.+) must be one of the following values: (.*)$/,
    validation((p, [v], l) =>
      tr(
        l,
        `${field(p, l)} şu bahalaryň biri bolmaly: ${v}.`,
        `Поле «${field(p, l)}» должно быть одним из значений: ${v}.`,
      ),
    ),
  ],
  [
    /^(.+) must be a boolean value$/,
    validation((p, _, l) =>
      tr(
        l,
        `${field(p, l)} hawa ýa-da ýok bolmaly.`,
        `Поле «${field(p, l)}» должно быть «да» или «нет».`,
      ),
    ),
  ],
  [
    /^All (.+)'s elements must be unique$/,
    validation((p, _, l) =>
      tr(
        l,
        `${field(p, l)} gaýtalanmaly däl.`,
        `Элементы поля «${field(p, l)}» не должны повторяться.`,
      ),
    ),
  ],
  [
    /^(.+) must be a URL address$/,
    validation((p, _, l) =>
      tr(
        l,
        `${field(p, l)} dogry salgy (URL) bolmaly.`,
        `Поле «${field(p, l)}» должно быть корректной ссылкой.`,
      ),
    ),
  ],
  [
    /^(.+) must be an email$/,
    validation((p, _, l) =>
      tr(
        l,
        `${field(p, l)} dogry e-poçta bolmaly.`,
        `Поле «${field(p, l)}» должно быть корректным e-mail.`,
      ),
    ),
  ],
  [
    /^(.+)'s byte length must fall into \((\d+), (\d+)\) range$/,
    validation((p, [a, b], l) =>
      tr(
        l,
        `${field(p, l)} uzynlygy ${a}–${b} baýt aralygynda bolmaly.`,
        `Длина поля «${field(p, l)}» должна быть от ${a} до ${b} байт.`,
      ),
    ),
  ],
  [
    /^(.+) should not be equal to (.+)$/,
    validation((p, [v], l) =>
      tr(
        l,
        `${field(p, l)} ${v} bolmaly däl.`,
        `Поле «${field(p, l)}» не должно быть равно ${v}.`,
      ),
    ),
  ],
  [
    /^(.+) must be a valid ISO 8601 date string$/,
    validation((p, _, l) =>
      tr(
        l,
        `${field(p, l)} dogry sene we wagt (ISO 8601) bolmaly.`,
        `Поле «${field(p, l)}» должно быть корректной датой (ISO 8601).`,
      ),
    ),
  ],
];

const BY_STATUS: Record<number, Text> = {
  400: EXACT['Bad Request'],
  401: EXACT.Unauthorized,
  403: EXACT.Forbidden,
  404: EXACT['Not Found'],
  409: {
    tk: 'Maglumatlar üýtgedi. Sahypany täzeläp, gaýtadan synanyşyň.',
    ru: 'Данные изменились. Обновите страницу и попробуйте снова.',
  },
  413: EXACT['Payload Too Large'],
  429: EXACT['Too Many Requests'],
};

/** The message in the caller's language, or null when the catalog has no entry for it. */
export function findTranslation(
  message: string,
  locale: Locale,
): string | null {
  if (locale === 'en') return message;
  const exact = EXACT[message];
  if (exact) return exact[locale];
  for (const [pattern, make] of RULES) {
    const match = message.match(pattern);
    if (match) return make(match)[locale];
  }
  return null;
}

/** Never English for tk/ru callers: unknown messages fall back to a general one for the status. */
export function translateMessage(
  message: string,
  locale: Locale,
  status: number,
): string {
  const found = findTranslation(message, locale);
  if (found !== null || locale === 'en') return found ?? message;
  return (BY_STATUS[status] ??
    (status < 500 ? BY_STATUS[400] : EXACT['Internal server error']))[locale];
}
