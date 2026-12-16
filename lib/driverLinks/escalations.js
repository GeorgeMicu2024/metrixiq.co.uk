// The private driver link supports all of the existing scorecard languages.
// CE stays untranslated in the tab itself: it is Amazon's metric abbreviation.
const labels = {
  en: ["Total CE", "Reported weeks", "The CE value comes from your scorecard. Some violations count more than once, so CE is not necessarily the number of separate complaints."],
  ro: ["Total CE", "Săptămâni raportate", "Valoarea CE provine din scorecard. Unele încălcări sunt ponderate, deci CE nu reprezintă neapărat numărul de reclamații distincte."],
  pl: ["Suma CE", "Tygodnie z danymi", "Wartość CE pochodzi z karty wyników. Niektóre naruszenia liczą się wielokrotnie, więc CE nie musi oznaczać liczby osobnych skarg."],
  bg: ["Общо CE", "Отчетени седмици", "Стойността CE е от картата с резултати. Някои нарушения се броят повече от веднъж, затова CE не е непременно броят на отделните оплаквания."],
  pt: ["Total CE", "Semanas com dados", "O valor CE vem do scorecard. Algumas infrações contam mais de uma vez, por isso CE não é necessariamente o número de reclamações distintas."],
  es: ["Total CE", "Semanas con datos", "El valor CE viene de tu scorecard. Algunas infracciones cuentan más de una vez, así que CE no es necesariamente el número de reclamaciones distintas."],
  it: ["Totale CE", "Settimane con dati", "Il valore CE proviene dalla scheda di valutazione. Alcune violazioni contano più volte, quindi CE non è necessariamente il numero di reclami distinti."],
  fr: ["Total CE", "Semaines renseignées", "La valeur CE provient de ton scorecard. Certaines infractions comptent plusieurs fois : CE n’est donc pas forcément le nombre de réclamations distinctes."],
  lt: ["Iš viso CE", "Savaitės su duomenimis", "CE reikšmė paimta iš rezultatų kortelės. Kai kurie pažeidimai skaičiuojami kelis kartus, todėl CE nebūtinai yra atskirų skundų skaičius."],
  hu: ["Összes CE", "Adattal rendelkező hetek", "A CE értéke a teljesítménykártyából származik. Egyes szabálysértések többször számítanak, így a CE nem feltétlenül az egyedi panaszok száma."],
  cs: ["Celkem CE", "Týdny s údaji", "Hodnota CE pochází z přehledu výsledků. Některá porušení se počítají vícekrát, takže CE nemusí být počet jednotlivých stížností."],
  sk: ["Celkom CE", "Týždne s údajmi", "Hodnota CE pochádza z prehľadu výsledkov. Niektoré porušenia sa počítajú viackrát, preto CE nemusí byť počet jednotlivých sťažností."],
  sq: ["CE gjithsej", "Javët me të dhëna", "Vlera CE vjen nga scorecard-i. Disa shkelje numërohen më shumë se një herë, ndaj CE nuk është domosdoshmërisht numri i ankesave të veçanta."],
  el: ["Σύνολο CE", "Εβδομάδες με δεδομένα", "Η τιμή CE προέρχεται από την κάρτα αποτελεσμάτων. Ορισμένες παραβάσεις μετρούν περισσότερες φορές, επομένως το CE δεν είναι απαραίτητα ο αριθμός ξεχωριστών παραπόνων."],
  tr: ["Toplam CE", "Veri bulunan haftalar", "CE değeri performans kartından gelir. Bazı ihlaller birden fazla sayılır; bu nedenle CE her zaman ayrı şikâyetlerin sayısı değildir."],
  uk: ["Усього CE", "Тижні з даними", "Значення CE взято з картки результатів. Деякі порушення враховуються кілька разів, тому CE не обов’язково дорівнює кількості окремих скарг."],
  ru: ["Всего CE", "Недели с данными", "Значение CE взято из карточки результатов. Некоторые нарушения учитываются несколько раз, поэтому CE не обязательно равно числу отдельных жалоб."],
  so: ["Wadarta CE", "Toddobaadyada xogta leh", "Qiimaha CE wuxuu ka yimaadaa kaarka waxqabadka. Xadgudubyada qaarkood dhowr jeer ayaa la tiriyaa, sidaas darteed CE mar walba ma aha tirada cabashooyinka kala duwan."],
  ur: ["کل CE", "رپورٹ شدہ ہفتے", "CE کی قدر اسکور کارڈ سے آتی ہے۔ بعض خلاف ورزیاں ایک سے زیادہ بار شمار ہوتی ہیں، اس لیے CE لازماً الگ الگ شکایات کی تعداد نہیں ہے۔"],
  hi: ["कुल CE", "रिपोर्ट किए गए सप्ताह", "CE का मान स्कोरकार्ड से आता है। कुछ उल्लंघन एक से अधिक बार गिने जाते हैं, इसलिए CE अलग-अलग शिकायतों की संख्या होना ज़रूरी नहीं है।"],
  pa: ["ਕੁੱਲ CE", "ਰਿਪੋਰਟ ਕੀਤੇ ਹਫ਼ਤੇ", "CE ਦਾ ਮੁੱਲ ਸਕੋਰਕਾਰਡ ਤੋਂ ਆਉਂਦਾ ਹੈ। ਕੁਝ ਉਲੰਘਣਾਵਾਂ ਇੱਕ ਤੋਂ ਵੱਧ ਵਾਰ ਗਿਣੀਆਂ ਜਾਂਦੀਆਂ ਹਨ, ਇਸ ਲਈ CE ਲਾਜ਼ਮੀ ਤੌਰ 'ਤੇ ਵੱਖਰੀਆਂ ਸ਼ਿਕਾਇਤਾਂ ਦੀ ਗਿਣਤੀ ਨਹੀਂ ਹੈ।"],
  bn: ["মোট CE", "তথ্য থাকা সপ্তাহ", "CE মান স্কোরকার্ড থেকে আসে। কিছু লঙ্ঘন একাধিকবার গণনা করা হয়, তাই CE সবসময় আলাদা অভিযোগের সংখ্যা নয়।"],
  ps: ["ټول CE", "راپور شوې اوونۍ", "د CE ارزښت له سکورکارډ څخه اخیستل کېږي. ځینې سرغړونې څو ځله حسابېږي، نو CE تل د جلا شکایتونو شمېر نه دی."],
  ar: ["إجمالي CE", "الأسابيع التي تتوفر بياناتها", "تأتي قيمة CE من بطاقة الأداء. تُحتسب بعض المخالفات أكثر من مرة، لذلك لا تعني CE بالضرورة عدد الشكاوى المنفصلة."],
};

export function escalationLabels(lang) {
  const [total, reportedWeeks, note] = labels[lang] || labels.en;
  return { total, reportedWeeks, note };
}
