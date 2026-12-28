import "dotenv/config";
import mongoose from "mongoose";
import config from "./config/index.js";
import Branch from "./models/Branch.js";
import SchoolClass from "./models/SchoolClass.js";
import AcademicYear from "./models/AcademicYear.js";
import Student from "./models/Student.js";
import { nextSequence, pad } from "./utils/sequence.js";

const DATA = {
  "classes": [
    {"class":"N1","students":[
      {"name":"IGANZE OWNER TYSAN"},{"name":"ABEZA liana kialla"},{"name":"ISIMBI ALLAN GIANNA"},{"name":"IKAZE GABBY"},{"name":"UWASE KEZA NEILLA"},{"name":"AGANZE SHIMWA LIAM"},{"name":"IMPANO BRIELLA KUNDWA"},{"name":"IRADUKUNDA QUADALLAH"},{"name":"ISHIMWE IVANKA BRIELLA"},{"name":"IBYIZAKORA CYUSA"},{"name":"HIRWA HAVILAH WYLEN"},{"name":"UWAYEZU AUDRIC BELANGE"},{"name":"SHIMWA AKALIZA SHEILLA"},{"name":"KIRENGA IMENA GAVEE"},{"name":"ABAYO SHEMA FISTO"},{"name":"MUCUNGUZI SHEMA IVAN"},{"name":"GISA SANO OWNER"},{"name":"AGABA SHAMI KEIDEN"},{"name":"AZANYIMIGISHA BONETTE ASIFIWE"},{"name":"IRADUKUNDA EMMANUEL SALOMON"},{"name":"IGIHOZO JEANM TIANA"},{"name":"IRANKUNDA DECLAN HOLLY"},{"name":"IRAKOZE NYAMBO PARFAIT"},{"name":"INGABIRE HOLLY ELIANNE"},{"name":"IKIREZI SANGWA QUEEN CHAILLA"},{"name":"TUMUKUNDE MIEN PAMELLA"},{"name":"BERWA INNOCENT AELLA"},{"name":"ISHYA GIOVANNI ALVARO"},{"name":"MUHOZA LOGAN"},{"name":"IMPANO MUGISHA CASON"},{"name":"NGARAMBE UWASE BRIELLA"},{"name":"BIGWI KABERA GAEL"},{"name":"KWIZERA PAX IVAN GAEL"},{"name":"BUGINGO IZERE IVY GALBINNNE"},{"name":"MUGISHA GISUBIZO ANAIER"},{"name":"KARANGWA AUBREY GAEL"},{"name":"KARIZA CRESIDA"},{"name":"GIRWENIMANIMANA KUNDWA AMOLA"},{"name":"ASHIMWE SHYAKA BRAVE"},{"name":"NYIRISHEMA ASLAN DARICIS"},{"name":"GISA JAYDEN NICE"},{"name":"MARI SHIRO MIHIGO"},{"name":"IGANZE BARON MANZI"},{"name":"IGANZE EYSE ANGEL SYKAELLA"},{"name":"GANZA HIRWA NATHAN"},{"name":"ISHIMWE SHEMA BRAVAN"},{"name":"NIYOGAKIZA JAYLENE"},{"name":"INEZA GANZA GABY"},{"name":"KAMBILA MAYOBO"},{"name":"GITEGO MERCI PARADISE"},{"name":"RUBONDO MIGUEL IKAZE"},{"name":"ISHYA OWNER GREY"},{"name":"NTWALI K TONNY KADAFFI"}
    ]},
    {"class":"N2","students":[
      {"name":"IMPANO GANZA ELIOR"},{"name":"MWIZA ALIELLA"},{"name":"NIYONSHUTI GIHOZO SAMUEL"},{"name":"GISA KABERA KYLAN"},{"name":"MPANO NADRA AI ZOE"},{"name":"NSHUTI TALENT MOREEN"},{"name":"AKEZA IRADUKUNDA JARIA"},{"name":"NIYIMFASHA ELIOTI TITI"},{"name":"ABIZEYE ANGEL JESCA"},{"name":"RUGERO FOI TYLER"},{"name":"ANAYA SANGWA MAKAYLA"},{"name":"IRAKOZE IHIRWA BRIELLA"},{"name":"NEZERWA ISIMBI ISRA GLEN"},{"name":"MUGISHA YVAN"},{"name":"MUHAWENIMANA BRIAN"},{"name":"IGABE PAISLEY PRIA"},{"name":"hirwa gift comfia"},{"name":"SHIMA ALNO BRAYAN"},{"name":"NEZA DUSHIME YANICK"},{"name":"GABE KARANGWA NAVEEN"},{"name":"SHAMI SHANIA BIANK"},{"name":"GITEGO AMORA PIELLA"},{"name":"IRAKOZE LUCKY LUIC"},{"name":"IMURANI SHARIF"},{"name":"ASHIMWE MAELLE CELECTY"},{"name":"IRAKOZE SONIA"},{"name":"IRUMVA MUGISHA ANNE JOSENNE"}
    ]},
    {"class":"N3","students":[
      {"name":"IMPANO IRIZA GANZA ELIOLLA"},{"name":"MANZI NGENZI THIERY ENZO"},{"name":"NGWIZA OMEGA BONEL"},{"name":"INEZA MIGUEL ERIC BORGE"},{"name":"ASHIMWE CRESSIDE MUTUYIMANA"},{"name":"TONA LILUAUO SAPINA GAVIELLA"},{"name":"UTUJE IGIHOZO IVY NAOME"},{"name":"UWIMANA GANZA"},{"name":"munezero iganze ornella"},{"name":"TIRAN IAN BIGWI"},{"name":"mugirase ineza bonette"},{"name":"AKINEZA AGRIPINE ISHEJA"},{"name":"UWAYO AIME GAEL"},{"name":"nshimiye brian"},{"name":"IZERE RUGAMBA KIAN"},{"name":"KAMIKAZI IANNA"},{"name":"ASHIMWE ADORABLE"},{"name":"CYUSA ALEE @ FRANK"},{"name":"GISA ALNO LUCKY"},{"name":"GISA KABERA KIAN"},{"name":"UWIHIRWE IGIHOZO ANISAA"},{"name":"ISHIMWE SANGWA ELVIN"},{"name":"IRADUKUNDA BENJAMIN"},{"name":"AGAHOZO MEGAN"},{"name":"NKUNDA ELIOT LIAM"},{"name":"NTETE MUSONERA RAYAN"},{"name":"NDANYUNZWE NOLAN"},{"name":"UMUHOZA ENZO CHLOE"},{"name":"RWAGASANA UMWIZA AMOLA"},{"name":"IRISA AMANTA BRUCE"}
    ]},
    {"class":"P1","students":[
      {"name":"IRISA YESA NAYAH"},{"name":"CYUZUZO MUSA"},{"name":"NGABO NSHIME ELLIO"},{"name":"ISHIMWE KELIA"},{"name":"MUTESI IRIS KALLEN"},{"name":"NIYOGAKIZA GAVIN LAGAN"},{"name":"BAHO LIONEL"},{"name":"CYUSA ALLAN RWIBUTSO"},{"name":"UWAYEZU ARCHANGE LOURENZO"},{"name":"UWITUZE ESTHER"},{"name":"ZARIKA ASMA"},{"name":"IGANZE LAVII CHAMU"},{"name":"NTWALI ATONE ELYON"},{"name":"AKARABO CHAILLA OLLA GAELLA"},{"name":"NIYONIRINGIYE EDDY BRUNO"},{"name":"UMWIZA AVIELLA"},{"name":"ISINGINZWE JEREMIE JUNIA"},{"name":"IZERE ISHEJA CAHILLA"},{"name":"INEZA GANZA FEVER"},{"name":"SANO MINEGA KELLAN"},{"name":"IHIRWE KEZA KEILLA"},{"name":"HAKIZIMANA UMWIZA KEILLA"},{"name":"KEZA MUPENZI OLLA KELLYSIE"},{"name":"NSHIMIYE GISA"},{"name":"DUSHIME MPANO KENNY LOICA"},{"name":"KALIZA MWIZA BRIELLA"},{"name":"IGANZE BERNICE HONETTE"},{"name":"IRAGANJE FEZAJEHOVANISE FRANK"},{"name":"IRADUKUNDA PAOLLA"},{"name":"GISA SHAMI SABON"},{"name":"NDIZEYE DANNY"},{"name":"IGENA SACH LAVI"},{"name":"HIRWA AIME CHRISTIAN"},{"name":"ISHEJA ELLA MUGABO"},{"name":"INGABIRE HAPPY CELENE"},{"name":"NIYIFASHA BILLY GODWIN"},{"name":"GAJU JOANNA JADE AUDREY"},{"name":"RWIBUTSO MIGUEL"},{"name":"INEZA NTWALI HOONORE"},{"name":"UWASE ISARO KESSY"},{"name":"IGANZE ANGEL CHRISPER"},{"name":"CYUBAHIRO PRINCE"}
    ]},
    {"class":"P2","students":[
      {"name":"ISIMBI ANNUALITE IRIBAGIZA"},{"name":"INEZA KENNY JOWANNAH"},{"name":"NIYONSHUTI HERO LUCKY"},{"name":"BYIRINGIRO GISA FAUSTINE"},{"name":"CYUSA CLEVER"},{"name":"IRATURINZE MAHORO LOUANGE"},{"name":"UWASE KALIZA GAELLA"},{"name":"RWAGASANA MILLA"},{"name":"KAMANZI ZION IAN"},{"name":"ISHIMWE POLE DERICK"},{"name":"INEZA OLGA SABINE"},{"name":"KUNDWA SHIMWA OLGA"},{"name":"GITEGO MFURAKAZI ELLA TANIA"},{"name":"CYUZUZO AIME BRIAN"},{"name":"GIHOZO AHIRWE HUGUETTE BRIELLA"},{"name":"IRAKOZE KIZA LINDA"},{"name":"ISINGINZWE GANZA AUDREY"},{"name":"RUGIRA INEZA SANO ALIAH"},{"name":"MUGISHA KUNDWA IRIS"},{"name":"NISINGINZWE IRAKOZE PROMISES"},{"name":"ISHIMWE SHYAKA BERTHRA"},{"name":"SHEMA GANZA DERRICK"},{"name":"SHIMWA WINNY AGAPE"},{"name":"DUSABIMANA JEAN"},{"name":"NIYIGENABYOSE NELLY RAYAN"},{"name":"KAYITANKORE BEGAN"},{"name":"ISHIMWE GAD IRIS"},{"name":"RUKUNDO INEZA BEBETO"},{"name":"IZERE AMAN AGREEN"},{"name":"INEZA KUNDWA KESSY"},{"name":"ISHEMARYASE MUKUNZI FEVER"},{"name":"UMWIZA NADIA HOLLY"},{"name":"BYISHIMO GISA PIERRO"},{"name":"HIRWA MILLAN"},{"name":"SHIMWA AVIELLA"},{"name":"AGANZE MARRY HAPPY"},{"name":"IGABE KWITONDA IVAN"}
    ]},
    {"class":"P3A","students":[
      {"name":"NISINGINZWE DAVID"},{"name":"SHAMI LEMMY IVAN"},{"name":"UMUTONIWASE ASIFIWE PIERRINE"},{"name":"KUNDWA ROZA OLGA"},{"name":"RWEMA GABY DUSINGINZWE"},{"name":"IGANZE SHIMWA ELVIS"},{"name":"RUMANZI IAN"},{"name":"AMASHIMWE FISTO"},{"name":"IRAKOZE IAN SEBA"},{"name":"HATEGEKA MUGISHA AXCEL"},{"name":"NIYONTEZE TIMEO"},{"name":"NEZA TONA OLIANKA"},{"name":"INEZA QUENN SANDRWA GATETE"},{"name":"NIMUFASHA INESS GAEL"},{"name":"INEZA ANGEL BRIANETTE"},{"name":"KAYITANKORE FLEX AXENAH"},{"name":"UWASE GITANGAZA GAEL"},{"name":"MUSHIME NGENZI CREDO"},{"name":"KARASIRA HIRWA AHAMUD"},{"name":"IRADUKUNDA CYOMORO PEACE"},{"name":"ISIMBI BIANKA"},{"name":"MUSANGWA IRAN"},{"name":"NIYOMUFASHA FESTOSSO"}
    ]},
    {"class":"P3B","students":[
      {"name":"NSABIMANA NIYO PEACEFUL"},{"name":"NKAKA SHAMI YVAN"},{"name":"GANZA CHRISTIAN"},{"name":"ISHIMWE BRUNO IAN"},{"name":"TUJYINAMA AIME BRUNO"},{"name":"IKUNDABAYO AFISA FRIDAUS"},{"name":"CYOMORO RASHFORD"},{"name":"KIRABO FEZA MUGABO"},{"name":"AGAHOZO GENESIS KAYLA"},{"name":"AGANZE ANGELO"},{"name":"NTWAYINGABO ACBERT GRATHAN"},{"name":"IGANZE KAZE EUNICE"},{"name":"ISHIMWE NIYONDAMYA CLEVER"},{"name":"NIIYOBYIRINGIRO BELYSE"},{"name":"RUKUNDO UWIZERA ALLIANE"},{"name":"KAMARO TEVA LEVIS"},{"name":"INEZA HOLLY NOLAN"},{"name":"KARANGWA MUCYO DYLAN"},{"name":"NISHIMWE ORNELLA"},{"name":"ERIC CYUBAHIRO IZABAYO"},{"name":"ISHIMWE LINAH TONA"},{"name":"SKYLA NGOMBWA GANZA"}
    ]},
    {"class":"P4","students":[
      {"name":"SHEMA ETAM"},{"name":"KWIZERA GAD"},{"name":"CYUSA CHANCE"},{"name":"CYIZA KAI ELLIOT"},{"name":"RUKUNDO MPANO PRINCE"},{"name":"HIRWA MUGABO IAN"},{"name":"ISHIMWE GATETE DYLAN"},{"name":"BYIRINGIRO CALEB"},{"name":"MUCYO JAYDEN LAZIL"},{"name":"CYUSA ELI PROMISES"},{"name":"MUCYO GISLAIN IAN"},{"name":"RUGENERA BRIGHT"},{"name":"AGANZE SAGE HIRWA"},{"name":"ISHIMWE IRAKOZE KEVIN"},{"name":"MURIGANDE ALLAH PRECISE"},{"name":"SHYAKA BRIANE"},{"name":"ISHEJA OWNER SHANIA"},{"name":"INEZA MUGABO LIELLINE"},{"name":"NZISABIRA AKARABO ANAISE"},{"name":"ISIMBI SHIMWA TRECY"},{"name":"KARABO CYNTHIA"},{"name":"IRUMVA UWASE JOYCE"},{"name":"ISHIMWE ABIGAEL QUEEN"},{"name":"BYUKUSENGE JEANETTE KEVIN"},{"name":"IRUMVA CYUZUZO SEPATIQUE"},{"name":"NIYONSHUTI GIHOZO SABRINE"},{"name":"INEZA LUCKY BELYSE HOPE"},{"name":"INEZA ARIELLA KADAFI"},{"name":"UWASE SONIA"},{"name":"ISHIMWE ELLA JOWANNAH"},{"name":"ISHIMWE GWIZA AMINA"},{"name":"LIZA KESSA MINEGA"},{"name":"UWASE BRIELLA"},{"name":"IGIRANEZA SHEMA ESTHER"},{"name":"IRAKOZE REILLA"},{"name":"UMUHOZA ISIMBI JOWANNAH"},{"name":"ISHIMWE BENIGNE"},{"name":"UWAMAHORO ALOYSIE"},{"name":"BWIZA ORNELLA"},{"name":"IRAKOZE RUTH"}
    ]},
    {"class":"P5A","students":[
      {"name":"IRADUKUNDA LINDA HENRIETTE"},{"name":"IRAKOZE HAPPY BELIEVE"},{"name":"CYUSA SHIMWA NOLAN"},{"name":"NTWALI VICKY HUGU"},{"name":"IRENE TESSY KADAFI"},{"name":"IMPANONZIZA ALLIANA DIGNE"},{"name":"ISHIMWE NELLY SCOVIA"},{"name":"AGIRANEZA NTWALI SAMANTH"},{"name":"UMUHOZA NADINE"},{"name":"NTWALI MANZI FRANK"},{"name":"NTWALI LOGAN KALE"},{"name":"KANIMBA WILSON BOY"},{"name":"DUSHIME JEAN BOY"},{"name":"UWIZEYE FAIDA"},{"name":"NDAGIJIMANA AKARABO NEEMA"},{"name":"KABAYIZA ORNELLA CHLOE"},{"name":"IRAKOZE CELECTY CLETY"},{"name":"NIYONGABO CONSTANT"},{"name":"ISHIMWE DARMELLA"},{"name":"CYUZUZO NTWALI GAVIN"},{"name":"ISHIMWE PACIFIQUE"},{"name":"UMUTONIWASE MPANO GADIELLA"},{"name":"IRASUBIZA KELLY"},{"name":"AGAHOZO LANI"},{"name":"MBABAZI ESTHER"},{"name":"UWASE SAMANTHA"},{"name":"HIRWA ELLA GISLAIN"},{"name":"DUSHIME AIME CHRISTIAN"},{"name":"GISUBIZO MUGABE JONATHAN"},{"name":"CYOMORO LUCKY"},{"name":"NSHUTI GANZA HONORE"},{"name":"ASHIMWE BIENVENE CHRISTIAN"},{"name":"SHIMWE MUCYO HERITIE"},{"name":"MUMARARUNGU SANYU"},{"name":"MUGISHA IAN LEG"}
    ]},
    {"class":"P5B","students":[
      {"name":"HIRWA KELLY"},{"name":"IRATUZI EMMY BRUNO VALENS"},{"name":"INEZA KING BRAIN"},{"name":"IRAKOZE BERITH"},{"name":"KANIMBA ANET GATESI"},{"name":"IRAKOZE SIFA DEBORAH"},{"name":"INEZA SHIMA KEILLA"},{"name":"ISIMBI DEBORAH"},{"name":"USANASE NICOLE"},{"name":"SHAMI NELLY PHILIPE"},{"name":"ISHIMWE HIRWA LIVENS"},{"name":"HIRWA GAB KENZO"},{"name":"MUGISHA AMIN"},{"name":"MUGISHA TURAKWISHIMIYE"},{"name":"IRINATWE SHYAKA BRINO"},{"name":"NIWEMFURA GANZA LAYN"},{"name":"MUCYO YVAN"},{"name":"IRANZI GISA KEVIN"},{"name":"NIYOBYOSE HIMBANZWE EZEKIEL"},{"name":"UBUNTUBWIMANA ISHEJA"},{"name":"IRAKOZE BENITHA"},{"name":"SONGA MINEGA KENETH"},{"name":"INEZAYASE PARFETTE"},{"name":"RUGIRA GISA ALAPH A"},{"name":"BARAKA ASMA"},{"name":"CYIZERE CYIZA BRIAN"},{"name":"DUSABE KUNZWA KAERAN"},{"name":"HIRWA YVAN"},{"name":"HABINEZA HIRWA HUGE JESSY"},{"name":"INKINDI TETA TANIA"},{"name":"AGASARO ORNELLA"}
    ]},
    {"class":"P6A","students":[
      {"name":"UWASE DIVINE"},{"name":"IGIHOZO BLENDAH JOLIE"},{"name":"MUTABAZI KEZA RACHEL"},{"name":"IRAKOZE RAISA"},{"name":"IRADUKUNDA MUTAKO YVONNE"},{"name":"IGIRANEZA GLORIA"},{"name":"GANZA GAD"},{"name":"BATETE EDITHA"},{"name":"INEZA KALIZA FIDELITE"},{"name":"ISINGIZWE CHRISTIAN"},{"name":"MUNEZERO FRED"},{"name":"NKUNDUMPOZA FERDINAND KASUSA"},{"name":"NKUNDUMPOZA IVAN KASUSA"},{"name":"RUTAYISIRE IKIREZI OLGA"},{"name":"GISA LIKA ELIO"},{"name":"INEZA UWASE BRENDAH"},{"name":"IRAKOZE UMURERWA PEACE"},{"name":"TUYISHIME BRUCE"},{"name":"INEZA NSHUTI NESTO"},{"name":"IRAKOZE KABEHO GRADY"},{"name":"MURIGANDE PROMISES"},{"name":"IMENA MANZI TRESOR"},{"name":"IRAKOZE CHRISTIAN"},{"name":"KEZA NADIA"},{"name":"MUGISHA KEVIN SAMUEL"},{"name":"GIHOZO HERNIETTE DANIELLA"},{"name":"AKARIZAMUHIRE ORNELLA"},{"name":"MUGISHA ENOCK"},{"name":"ISHIMWE TETA DARLENE"},{"name":"IHIRWE SHALVE ALDO"}
    ]},
    {"class":"P6B","students":[
      {"name":"BRAVE ITANGISHAKA"},{"name":"SHIMIRWA SERGE BERNUS"},{"name":"ISIMBI NELLY GIFT"},{"name":"AGASARO ISIMBI ORNELLA"},{"name":"NIYONSHUTI GIFT SAVIOUR"},{"name":"IRADUKUNDA ATETE NEILLA"},{"name":"IRIHOSE MEGHAN"},{"name":"IRAKOZE EMMANUELLA VALOISE"},{"name":"AKARIZA JAMVIER"},{"name":"SHEMA CALVIN"},{"name":"CYUSA RUGAMBA BERNABE"},{"name":"TWIZEYIMANA BONNY"},{"name":"DUSABE SHIMWA CHRISLEY"},{"name":"IRASUBIZA JEAN DE DIEN"},{"name":"ISINGINZWE ALNO"},{"name":"NTWALI FISTO"},{"name":"GIRANEZA MUGABO YANICK"},{"name":"NTWALI KELVIN GIFT"},{"name":"IGANZE SHAMI KENNY"},{"name":"KEZA OLLA"},{"name":"IRAKOZE GISELLE"},{"name":"NSABIMANA MUTUZO BONCOEUR"},{"name":"INEZA KIIZA LINAH"},{"name":"ABBEY ISHEJA KALE"},{"name":"HAKUZIAMANA IHAME ROBERTO"},{"name":"INEZA BLESSING CHAILLA"},{"name":"AGAHOZO BUTERA NOLLAN"},{"name":"ASHIMWE MUKUNZI AIME DARISIA"},{"name":"INEZA NAZINDA BETTY KETTY QUEEN"},{"name":"MUGISHA EDSON JARVIS"},{"name":"TUYIZERE ERIC"},{"name":"INEZA MUGISHA RONALD"}
    ]}
  ]
};

function splitName(full) {
  const clean = String(full || '').trim().replace(/\s+/g, ' ');
  const parts = clean.split(' ');
  if (parts.length === 1) return { firstName: parts[0], lastName: '-' };
  return { firstName: parts[0], lastName: parts.slice(1).join(' ') };
}

function classOrder(name) {
  const m = String(name).toUpperCase().match(/([NP])\s*(\d+)([A-Z]?)/);
  if (!m) return 999;
  const base = (m[1] === 'N' ? 0 : 100) + Number(m[2]) * 10;
  const suffix = m[3] ? (m[3].charCodeAt(0) - 64) : 0;
  return base + suffix;
}

async function run() {
  await mongoose.connect(config.mongoUri);
  console.log('Connected');

  const branch = await Branch.findOne({ code: 'GISOZI' });
  if (!branch) throw new Error('GISOZI branch not found. Run migrate:branches first.');

  const yearName = process.env.ACADEMIC_YEAR || '2026';
  const term = process.env.TERM || 'Term 1';

  let year = await AcademicYear.findOne({ branch: branch._id, name: yearName });
  if (!year) {
    year = await AcademicYear.create({
      branch: branch._id,
      name: yearName,
      isActive: true,
      terms: [{ name: 'Term 1' }, { name: 'Term 2' }, { name: 'Term 3' }],
    });
    console.log('Created academic year:', yearName);
  } else {
    console.log('Using academic year:', yearName);
  }

  let createdClasses = 0;
  let createdStudents = 0;
  let skippedStudents = 0;

  for (const group of DATA.classes) {
    const name = String(group.class).trim().toUpperCase();
    const level = name.startsWith('N') ? 'NURSERY' : 'PRIMARY';
    let cls = await SchoolClass.findOne({ branch: branch._id, name });
    if (!cls) {
      cls = await SchoolClass.create({ branch: branch._id, name, level, order: classOrder(name), status: 'ACTIVE' });
      createdClasses++;
      console.log('Created class:', name);
    }

    for (const s of group.students) {
      const full = String(s.name || '').trim().replace(/\s+/g, ' ');
      if (!full) continue;
      const { firstName, lastName } = splitName(full);
      // Avoid accidental double-run duplicates (same name+class+year+term)
      const key = `${firstName.toLowerCase()}|${lastName.toLowerCase()}|${cls._id}|${year._id}|${term}`;
      if (globalThis.__gisoziSeen?.has(key)) { skippedStudents++; continue; }
      globalThis.__gisoziSeen = globalThis.__gisoziSeen || new Set();
      // if already exists in DB, skip
      const existing = await Student.findOne({
        branch: branch._id,
        firstName: new RegExp(`^${firstName.replace(/[.*+?^${}()|[\]\\]/g, '\\      const existing = await Student.findOne({
        branch: branch._id,
        firstName: new RegExp(`^${firstName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`, 'i'),
        lastName: new RegExp(`^${lastName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`, 'i'),
        class: cls._id,
        academicYear: year._id,
        term,
      });
      if (existing) { skippedStudents++; continue; }')}﻿import "dotenv/config";
import mongoose from "mongoose";
import config from "./config/index.js";
import Branch from "./models/Branch.js";
import SchoolClass from "./models/SchoolClass.js";
import AcademicYear from "./models/AcademicYear.js";
import Student from "./models/Student.js";
import { nextSequence, pad } from "./utils/sequence.js";

const DATA = {
  "classes": [
    {"class":"N1","students":[
      {"name":"IGANZE OWNER TYSAN"},{"name":"ABEZA liana kialla"},{"name":"ISIMBI ALLAN GIANNA"},{"name":"IKAZE GABBY"},{"name":"UWASE KEZA NEILLA"},{"name":"AGANZE SHIMWA LIAM"},{"name":"IMPANO BRIELLA KUNDWA"},{"name":"IRADUKUNDA QUADALLAH"},{"name":"ISHIMWE IVANKA BRIELLA"},{"name":"IBYIZAKORA CYUSA"},{"name":"HIRWA HAVILAH WYLEN"},{"name":"UWAYEZU AUDRIC BELANGE"},{"name":"SHIMWA AKALIZA SHEILLA"},{"name":"KIRENGA IMENA GAVEE"},{"name":"ABAYO SHEMA FISTO"},{"name":"MUCUNGUZI SHEMA IVAN"},{"name":"GISA SANO OWNER"},{"name":"AGABA SHAMI KEIDEN"},{"name":"AZANYIMIGISHA BONETTE ASIFIWE"},{"name":"IRADUKUNDA EMMANUEL SALOMON"},{"name":"IGIHOZO JEANM TIANA"},{"name":"IRANKUNDA DECLAN HOLLY"},{"name":"IRAKOZE NYAMBO PARFAIT"},{"name":"INGABIRE HOLLY ELIANNE"},{"name":"IKIREZI SANGWA QUEEN CHAILLA"},{"name":"TUMUKUNDE MIEN PAMELLA"},{"name":"BERWA INNOCENT AELLA"},{"name":"ISHYA GIOVANNI ALVARO"},{"name":"MUHOZA LOGAN"},{"name":"IMPANO MUGISHA CASON"},{"name":"NGARAMBE UWASE BRIELLA"},{"name":"BIGWI KABERA GAEL"},{"name":"KWIZERA PAX IVAN GAEL"},{"name":"BUGINGO IZERE IVY GALBINNNE"},{"name":"MUGISHA GISUBIZO ANAIER"},{"name":"KARANGWA AUBREY GAEL"},{"name":"KARIZA CRESIDA"},{"name":"GIRWENIMANIMANA KUNDWA AMOLA"},{"name":"ASHIMWE SHYAKA BRAVE"},{"name":"NYIRISHEMA ASLAN DARICIS"},{"name":"GISA JAYDEN NICE"},{"name":"MARI SHIRO MIHIGO"},{"name":"IGANZE BARON MANZI"},{"name":"IGANZE EYSE ANGEL SYKAELLA"},{"name":"GANZA HIRWA NATHAN"},{"name":"ISHIMWE SHEMA BRAVAN"},{"name":"NIYOGAKIZA JAYLENE"},{"name":"INEZA GANZA GABY"},{"name":"KAMBILA MAYOBO"},{"name":"GITEGO MERCI PARADISE"},{"name":"RUBONDO MIGUEL IKAZE"},{"name":"ISHYA OWNER GREY"},{"name":"NTWALI K TONNY KADAFFI"}
    ]},
    {"class":"N2","students":[
      {"name":"IMPANO GANZA ELIOR"},{"name":"MWIZA ALIELLA"},{"name":"NIYONSHUTI GIHOZO SAMUEL"},{"name":"GISA KABERA KYLAN"},{"name":"MPANO NADRA AI ZOE"},{"name":"NSHUTI TALENT MOREEN"},{"name":"AKEZA IRADUKUNDA JARIA"},{"name":"NIYIMFASHA ELIOTI TITI"},{"name":"ABIZEYE ANGEL JESCA"},{"name":"RUGERO FOI TYLER"},{"name":"ANAYA SANGWA MAKAYLA"},{"name":"IRAKOZE IHIRWA BRIELLA"},{"name":"NEZERWA ISIMBI ISRA GLEN"},{"name":"MUGISHA YVAN"},{"name":"MUHAWENIMANA BRIAN"},{"name":"IGABE PAISLEY PRIA"},{"name":"hirwa gift comfia"},{"name":"SHIMA ALNO BRAYAN"},{"name":"NEZA DUSHIME YANICK"},{"name":"GABE KARANGWA NAVEEN"},{"name":"SHAMI SHANIA BIANK"},{"name":"GITEGO AMORA PIELLA"},{"name":"IRAKOZE LUCKY LUIC"},{"name":"IMURANI SHARIF"},{"name":"ASHIMWE MAELLE CELECTY"},{"name":"IRAKOZE SONIA"},{"name":"IRUMVA MUGISHA ANNE JOSENNE"}
    ]},
    {"class":"N3","students":[
      {"name":"IMPANO IRIZA GANZA ELIOLLA"},{"name":"MANZI NGENZI THIERY ENZO"},{"name":"NGWIZA OMEGA BONEL"},{"name":"INEZA MIGUEL ERIC BORGE"},{"name":"ASHIMWE CRESSIDE MUTUYIMANA"},{"name":"TONA LILUAUO SAPINA GAVIELLA"},{"name":"UTUJE IGIHOZO IVY NAOME"},{"name":"UWIMANA GANZA"},{"name":"munezero iganze ornella"},{"name":"TIRAN IAN BIGWI"},{"name":"mugirase ineza bonette"},{"name":"AKINEZA AGRIPINE ISHEJA"},{"name":"UWAYO AIME GAEL"},{"name":"nshimiye brian"},{"name":"IZERE RUGAMBA KIAN"},{"name":"KAMIKAZI IANNA"},{"name":"ASHIMWE ADORABLE"},{"name":"CYUSA ALEE @ FRANK"},{"name":"GISA ALNO LUCKY"},{"name":"GISA KABERA KIAN"},{"name":"UWIHIRWE IGIHOZO ANISAA"},{"name":"ISHIMWE SANGWA ELVIN"},{"name":"IRADUKUNDA BENJAMIN"},{"name":"AGAHOZO MEGAN"},{"name":"NKUNDA ELIOT LIAM"},{"name":"NTETE MUSONERA RAYAN"},{"name":"NDANYUNZWE NOLAN"},{"name":"UMUHOZA ENZO CHLOE"},{"name":"RWAGASANA UMWIZA AMOLA"},{"name":"IRISA AMANTA BRUCE"}
    ]},
    {"class":"P1","students":[
      {"name":"IRISA YESA NAYAH"},{"name":"CYUZUZO MUSA"},{"name":"NGABO NSHIME ELLIO"},{"name":"ISHIMWE KELIA"},{"name":"MUTESI IRIS KALLEN"},{"name":"NIYOGAKIZA GAVIN LAGAN"},{"name":"BAHO LIONEL"},{"name":"CYUSA ALLAN RWIBUTSO"},{"name":"UWAYEZU ARCHANGE LOURENZO"},{"name":"UWITUZE ESTHER"},{"name":"ZARIKA ASMA"},{"name":"IGANZE LAVII CHAMU"},{"name":"NTWALI ATONE ELYON"},{"name":"AKARABO CHAILLA OLLA GAELLA"},{"name":"NIYONIRINGIYE EDDY BRUNO"},{"name":"UMWIZA AVIELLA"},{"name":"ISINGINZWE JEREMIE JUNIA"},{"name":"IZERE ISHEJA CAHILLA"},{"name":"INEZA GANZA FEVER"},{"name":"SANO MINEGA KELLAN"},{"name":"IHIRWE KEZA KEILLA"},{"name":"HAKIZIMANA UMWIZA KEILLA"},{"name":"KEZA MUPENZI OLLA KELLYSIE"},{"name":"NSHIMIYE GISA"},{"name":"DUSHIME MPANO KENNY LOICA"},{"name":"KALIZA MWIZA BRIELLA"},{"name":"IGANZE BERNICE HONETTE"},{"name":"IRAGANJE FEZAJEHOVANISE FRANK"},{"name":"IRADUKUNDA PAOLLA"},{"name":"GISA SHAMI SABON"},{"name":"NDIZEYE DANNY"},{"name":"IGENA SACH LAVI"},{"name":"HIRWA AIME CHRISTIAN"},{"name":"ISHEJA ELLA MUGABO"},{"name":"INGABIRE HAPPY CELENE"},{"name":"NIYIFASHA BILLY GODWIN"},{"name":"GAJU JOANNA JADE AUDREY"},{"name":"RWIBUTSO MIGUEL"},{"name":"INEZA NTWALI HOONORE"},{"name":"UWASE ISARO KESSY"},{"name":"IGANZE ANGEL CHRISPER"},{"name":"CYUBAHIRO PRINCE"}
    ]},
    {"class":"P2","students":[
      {"name":"ISIMBI ANNUALITE IRIBAGIZA"},{"name":"INEZA KENNY JOWANNAH"},{"name":"NIYONSHUTI HERO LUCKY"},{"name":"BYIRINGIRO GISA FAUSTINE"},{"name":"CYUSA CLEVER"},{"name":"IRATURINZE MAHORO LOUANGE"},{"name":"UWASE KALIZA GAELLA"},{"name":"RWAGASANA MILLA"},{"name":"KAMANZI ZION IAN"},{"name":"ISHIMWE POLE DERICK"},{"name":"INEZA OLGA SABINE"},{"name":"KUNDWA SHIMWA OLGA"},{"name":"GITEGO MFURAKAZI ELLA TANIA"},{"name":"CYUZUZO AIME BRIAN"},{"name":"GIHOZO AHIRWE HUGUETTE BRIELLA"},{"name":"IRAKOZE KIZA LINDA"},{"name":"ISINGINZWE GANZA AUDREY"},{"name":"RUGIRA INEZA SANO ALIAH"},{"name":"MUGISHA KUNDWA IRIS"},{"name":"NISINGINZWE IRAKOZE PROMISES"},{"name":"ISHIMWE SHYAKA BERTHRA"},{"name":"SHEMA GANZA DERRICK"},{"name":"SHIMWA WINNY AGAPE"},{"name":"DUSABIMANA JEAN"},{"name":"NIYIGENABYOSE NELLY RAYAN"},{"name":"KAYITANKORE BEGAN"},{"name":"ISHIMWE GAD IRIS"},{"name":"RUKUNDO INEZA BEBETO"},{"name":"IZERE AMAN AGREEN"},{"name":"INEZA KUNDWA KESSY"},{"name":"ISHEMARYASE MUKUNZI FEVER"},{"name":"UMWIZA NADIA HOLLY"},{"name":"BYISHIMO GISA PIERRO"},{"name":"HIRWA MILLAN"},{"name":"SHIMWA AVIELLA"},{"name":"AGANZE MARRY HAPPY"},{"name":"IGABE KWITONDA IVAN"}
    ]},
    {"class":"P3A","students":[
      {"name":"NISINGINZWE DAVID"},{"name":"SHAMI LEMMY IVAN"},{"name":"UMUTONIWASE ASIFIWE PIERRINE"},{"name":"KUNDWA ROZA OLGA"},{"name":"RWEMA GABY DUSINGINZWE"},{"name":"IGANZE SHIMWA ELVIS"},{"name":"RUMANZI IAN"},{"name":"AMASHIMWE FISTO"},{"name":"IRAKOZE IAN SEBA"},{"name":"HATEGEKA MUGISHA AXCEL"},{"name":"NIYONTEZE TIMEO"},{"name":"NEZA TONA OLIANKA"},{"name":"INEZA QUENN SANDRWA GATETE"},{"name":"NIMUFASHA INESS GAEL"},{"name":"INEZA ANGEL BRIANETTE"},{"name":"KAYITANKORE FLEX AXENAH"},{"name":"UWASE GITANGAZA GAEL"},{"name":"MUSHIME NGENZI CREDO"},{"name":"KARASIRA HIRWA AHAMUD"},{"name":"IRADUKUNDA CYOMORO PEACE"},{"name":"ISIMBI BIANKA"},{"name":"MUSANGWA IRAN"},{"name":"NIYOMUFASHA FESTOSSO"}
    ]},
    {"class":"P3B","students":[
      {"name":"NSABIMANA NIYO PEACEFUL"},{"name":"NKAKA SHAMI YVAN"},{"name":"GANZA CHRISTIAN"},{"name":"ISHIMWE BRUNO IAN"},{"name":"TUJYINAMA AIME BRUNO"},{"name":"IKUNDABAYO AFISA FRIDAUS"},{"name":"CYOMORO RASHFORD"},{"name":"KIRABO FEZA MUGABO"},{"name":"AGAHOZO GENESIS KAYLA"},{"name":"AGANZE ANGELO"},{"name":"NTWAYINGABO ACBERT GRATHAN"},{"name":"IGANZE KAZE EUNICE"},{"name":"ISHIMWE NIYONDAMYA CLEVER"},{"name":"NIIYOBYIRINGIRO BELYSE"},{"name":"RUKUNDO UWIZERA ALLIANE"},{"name":"KAMARO TEVA LEVIS"},{"name":"INEZA HOLLY NOLAN"},{"name":"KARANGWA MUCYO DYLAN"},{"name":"NISHIMWE ORNELLA"},{"name":"ERIC CYUBAHIRO IZABAYO"},{"name":"ISHIMWE LINAH TONA"},{"name":"SKYLA NGOMBWA GANZA"}
    ]},
    {"class":"P4","students":[
      {"name":"SHEMA ETAM"},{"name":"KWIZERA GAD"},{"name":"CYUSA CHANCE"},{"name":"CYIZA KAI ELLIOT"},{"name":"RUKUNDO MPANO PRINCE"},{"name":"HIRWA MUGABO IAN"},{"name":"ISHIMWE GATETE DYLAN"},{"name":"BYIRINGIRO CALEB"},{"name":"MUCYO JAYDEN LAZIL"},{"name":"CYUSA ELI PROMISES"},{"name":"MUCYO GISLAIN IAN"},{"name":"RUGENERA BRIGHT"},{"name":"AGANZE SAGE HIRWA"},{"name":"ISHIMWE IRAKOZE KEVIN"},{"name":"MURIGANDE ALLAH PRECISE"},{"name":"SHYAKA BRIANE"},{"name":"ISHEJA OWNER SHANIA"},{"name":"INEZA MUGABO LIELLINE"},{"name":"NZISABIRA AKARABO ANAISE"},{"name":"ISIMBI SHIMWA TRECY"},{"name":"KARABO CYNTHIA"},{"name":"IRUMVA UWASE JOYCE"},{"name":"ISHIMWE ABIGAEL QUEEN"},{"name":"BYUKUSENGE JEANETTE KEVIN"},{"name":"IRUMVA CYUZUZO SEPATIQUE"},{"name":"NIYONSHUTI GIHOZO SABRINE"},{"name":"INEZA LUCKY BELYSE HOPE"},{"name":"INEZA ARIELLA KADAFI"},{"name":"UWASE SONIA"},{"name":"ISHIMWE ELLA JOWANNAH"},{"name":"ISHIMWE GWIZA AMINA"},{"name":"LIZA KESSA MINEGA"},{"name":"UWASE BRIELLA"},{"name":"IGIRANEZA SHEMA ESTHER"},{"name":"IRAKOZE REILLA"},{"name":"UMUHOZA ISIMBI JOWANNAH"},{"name":"ISHIMWE BENIGNE"},{"name":"UWAMAHORO ALOYSIE"},{"name":"BWIZA ORNELLA"},{"name":"IRAKOZE RUTH"}
    ]},
    {"class":"P5A","students":[
      {"name":"IRADUKUNDA LINDA HENRIETTE"},{"name":"IRAKOZE HAPPY BELIEVE"},{"name":"CYUSA SHIMWA NOLAN"},{"name":"NTWALI VICKY HUGU"},{"name":"IRENE TESSY KADAFI"},{"name":"IMPANONZIZA ALLIANA DIGNE"},{"name":"ISHIMWE NELLY SCOVIA"},{"name":"AGIRANEZA NTWALI SAMANTH"},{"name":"UMUHOZA NADINE"},{"name":"NTWALI MANZI FRANK"},{"name":"NTWALI LOGAN KALE"},{"name":"KANIMBA WILSON BOY"},{"name":"DUSHIME JEAN BOY"},{"name":"UWIZEYE FAIDA"},{"name":"NDAGIJIMANA AKARABO NEEMA"},{"name":"KABAYIZA ORNELLA CHLOE"},{"name":"IRAKOZE CELECTY CLETY"},{"name":"NIYONGABO CONSTANT"},{"name":"ISHIMWE DARMELLA"},{"name":"CYUZUZO NTWALI GAVIN"},{"name":"ISHIMWE PACIFIQUE"},{"name":"UMUTONIWASE MPANO GADIELLA"},{"name":"IRASUBIZA KELLY"},{"name":"AGAHOZO LANI"},{"name":"MBABAZI ESTHER"},{"name":"UWASE SAMANTHA"},{"name":"HIRWA ELLA GISLAIN"},{"name":"DUSHIME AIME CHRISTIAN"},{"name":"GISUBIZO MUGABE JONATHAN"},{"name":"CYOMORO LUCKY"},{"name":"NSHUTI GANZA HONORE"},{"name":"ASHIMWE BIENVENE CHRISTIAN"},{"name":"SHIMWE MUCYO HERITIE"},{"name":"MUMARARUNGU SANYU"},{"name":"MUGISHA IAN LEG"}
    ]},
    {"class":"P5B","students":[
      {"name":"HIRWA KELLY"},{"name":"IRATUZI EMMY BRUNO VALENS"},{"name":"INEZA KING BRAIN"},{"name":"IRAKOZE BERITH"},{"name":"KANIMBA ANET GATESI"},{"name":"IRAKOZE SIFA DEBORAH"},{"name":"INEZA SHIMA KEILLA"},{"name":"ISIMBI DEBORAH"},{"name":"USANASE NICOLE"},{"name":"SHAMI NELLY PHILIPE"},{"name":"ISHIMWE HIRWA LIVENS"},{"name":"HIRWA GAB KENZO"},{"name":"MUGISHA AMIN"},{"name":"MUGISHA TURAKWISHIMIYE"},{"name":"IRINATWE SHYAKA BRINO"},{"name":"NIWEMFURA GANZA LAYN"},{"name":"MUCYO YVAN"},{"name":"IRANZI GISA KEVIN"},{"name":"NIYOBYOSE HIMBANZWE EZEKIEL"},{"name":"UBUNTUBWIMANA ISHEJA"},{"name":"IRAKOZE BENITHA"},{"name":"SONGA MINEGA KENETH"},{"name":"INEZAYASE PARFETTE"},{"name":"RUGIRA GISA ALAPH A"},{"name":"BARAKA ASMA"},{"name":"CYIZERE CYIZA BRIAN"},{"name":"DUSABE KUNZWA KAERAN"},{"name":"HIRWA YVAN"},{"name":"HABINEZA HIRWA HUGE JESSY"},{"name":"INKINDI TETA TANIA"},{"name":"AGASARO ORNELLA"}
    ]},
    {"class":"P6A","students":[
      {"name":"UWASE DIVINE"},{"name":"IGIHOZO BLENDAH JOLIE"},{"name":"MUTABAZI KEZA RACHEL"},{"name":"IRAKOZE RAISA"},{"name":"IRADUKUNDA MUTAKO YVONNE"},{"name":"IGIRANEZA GLORIA"},{"name":"GANZA GAD"},{"name":"BATETE EDITHA"},{"name":"INEZA KALIZA FIDELITE"},{"name":"ISINGIZWE CHRISTIAN"},{"name":"MUNEZERO FRED"},{"name":"NKUNDUMPOZA FERDINAND KASUSA"},{"name":"NKUNDUMPOZA IVAN KASUSA"},{"name":"RUTAYISIRE IKIREZI OLGA"},{"name":"GISA LIKA ELIO"},{"name":"INEZA UWASE BRENDAH"},{"name":"IRAKOZE UMURERWA PEACE"},{"name":"TUYISHIME BRUCE"},{"name":"INEZA NSHUTI NESTO"},{"name":"IRAKOZE KABEHO GRADY"},{"name":"MURIGANDE PROMISES"},{"name":"IMENA MANZI TRESOR"},{"name":"IRAKOZE CHRISTIAN"},{"name":"KEZA NADIA"},{"name":"MUGISHA KEVIN SAMUEL"},{"name":"GIHOZO HERNIETTE DANIELLA"},{"name":"AKARIZAMUHIRE ORNELLA"},{"name":"MUGISHA ENOCK"},{"name":"ISHIMWE TETA DARLENE"},{"name":"IHIRWE SHALVE ALDO"}
    ]},
    {"class":"P6B","students":[
      {"name":"BRAVE ITANGISHAKA"},{"name":"SHIMIRWA SERGE BERNUS"},{"name":"ISIMBI NELLY GIFT"},{"name":"AGASARO ISIMBI ORNELLA"},{"name":"NIYONSHUTI GIFT SAVIOUR"},{"name":"IRADUKUNDA ATETE NEILLA"},{"name":"IRIHOSE MEGHAN"},{"name":"IRAKOZE EMMANUELLA VALOISE"},{"name":"AKARIZA JAMVIER"},{"name":"SHEMA CALVIN"},{"name":"CYUSA RUGAMBA BERNABE"},{"name":"TWIZEYIMANA BONNY"},{"name":"DUSABE SHIMWA CHRISLEY"},{"name":"IRASUBIZA JEAN DE DIEN"},{"name":"ISINGINZWE ALNO"},{"name":"NTWALI FISTO"},{"name":"GIRANEZA MUGABO YANICK"},{"name":"NTWALI KELVIN GIFT"},{"name":"IGANZE SHAMI KENNY"},{"name":"KEZA OLLA"},{"name":"IRAKOZE GISELLE"},{"name":"NSABIMANA MUTUZO BONCOEUR"},{"name":"INEZA KIIZA LINAH"},{"name":"ABBEY ISHEJA KALE"},{"name":"HAKUZIAMANA IHAME ROBERTO"},{"name":"INEZA BLESSING CHAILLA"},{"name":"AGAHOZO BUTERA NOLLAN"},{"name":"ASHIMWE MUKUNZI AIME DARISIA"},{"name":"INEZA NAZINDA BETTY KETTY QUEEN"},{"name":"MUGISHA EDSON JARVIS"},{"name":"TUYIZERE ERIC"},{"name":"INEZA MUGISHA RONALD"}
    ]}
  ]
};

function splitName(full) {
  const clean = String(full || '').trim().replace(/\s+/g, ' ');
  const parts = clean.split(' ');
  if (parts.length === 1) return { firstName: parts[0], lastName: '-' };
  return { firstName: parts[0], lastName: parts.slice(1).join(' ') };
}

function classOrder(name) {
  const m = String(name).toUpperCase().match(/([NP])\s*(\d+)([A-Z]?)/);
  if (!m) return 999;
  const base = (m[1] === 'N' ? 0 : 100) + Number(m[2]) * 10;
  const suffix = m[3] ? (m[3].charCodeAt(0) - 64) : 0;
  return base + suffix;
}

async function run() {
  await mongoose.connect(config.mongoUri);
  console.log('Connected');

  const branch = await Branch.findOne({ code: 'GISOZI' });
  if (!branch) throw new Error('GISOZI branch not found. Run migrate:branches first.');

  const yearName = process.env.ACADEMIC_YEAR || '2026';
  const term = process.env.TERM || 'Term 1';

  let year = await AcademicYear.findOne({ branch: branch._id, name: yearName });
  if (!year) {
    year = await AcademicYear.create({
      branch: branch._id,
      name: yearName,
      isActive: true,
      terms: [{ name: 'Term 1' }, { name: 'Term 2' }, { name: 'Term 3' }],
    });
    console.log('Created academic year:', yearName);
  } else {
    console.log('Using academic year:', yearName);
  }

  let createdClasses = 0;
  let createdStudents = 0;
  let skippedStudents = 0;

  for (const group of DATA.classes) {
    const name = String(group.class).trim().toUpperCase();
    const level = name.startsWith('N') ? 'NURSERY' : 'PRIMARY';
    let cls = await SchoolClass.findOne({ branch: branch._id, name });
    if (!cls) {
      cls = await SchoolClass.create({ branch: branch._id, name, level, order: classOrder(name), status: 'ACTIVE' });
      createdClasses++;
      console.log('Created class:', name);
    }

    for (const s of group.students) {
      const full = String(s.name || '').trim().replace(/\s+/g, ' ');
      if (!full) continue;
      const { firstName, lastName } = splitName(full);
, 'i'),
        lastName: new RegExp(`^${lastName.replace(/[.*+?^${}()|[\]\\]/g, '\\      const existing = await Student.findOne({
        branch: branch._id,
        firstName: new RegExp(`^${firstName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`, 'i'),
        lastName: new RegExp(`^${lastName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`, 'i'),
        class: cls._id,
        academicYear: year._id,
        term,
      });
      if (existing) { skippedStudents++; continue; }')}﻿import "dotenv/config";
import mongoose from "mongoose";
import config from "./config/index.js";
import Branch from "./models/Branch.js";
import SchoolClass from "./models/SchoolClass.js";
import AcademicYear from "./models/AcademicYear.js";
import Student from "./models/Student.js";
import { nextSequence, pad } from "./utils/sequence.js";

const DATA = {
  "classes": [
    {"class":"N1","students":[
      {"name":"IGANZE OWNER TYSAN"},{"name":"ABEZA liana kialla"},{"name":"ISIMBI ALLAN GIANNA"},{"name":"IKAZE GABBY"},{"name":"UWASE KEZA NEILLA"},{"name":"AGANZE SHIMWA LIAM"},{"name":"IMPANO BRIELLA KUNDWA"},{"name":"IRADUKUNDA QUADALLAH"},{"name":"ISHIMWE IVANKA BRIELLA"},{"name":"IBYIZAKORA CYUSA"},{"name":"HIRWA HAVILAH WYLEN"},{"name":"UWAYEZU AUDRIC BELANGE"},{"name":"SHIMWA AKALIZA SHEILLA"},{"name":"KIRENGA IMENA GAVEE"},{"name":"ABAYO SHEMA FISTO"},{"name":"MUCUNGUZI SHEMA IVAN"},{"name":"GISA SANO OWNER"},{"name":"AGABA SHAMI KEIDEN"},{"name":"AZANYIMIGISHA BONETTE ASIFIWE"},{"name":"IRADUKUNDA EMMANUEL SALOMON"},{"name":"IGIHOZO JEANM TIANA"},{"name":"IRANKUNDA DECLAN HOLLY"},{"name":"IRAKOZE NYAMBO PARFAIT"},{"name":"INGABIRE HOLLY ELIANNE"},{"name":"IKIREZI SANGWA QUEEN CHAILLA"},{"name":"TUMUKUNDE MIEN PAMELLA"},{"name":"BERWA INNOCENT AELLA"},{"name":"ISHYA GIOVANNI ALVARO"},{"name":"MUHOZA LOGAN"},{"name":"IMPANO MUGISHA CASON"},{"name":"NGARAMBE UWASE BRIELLA"},{"name":"BIGWI KABERA GAEL"},{"name":"KWIZERA PAX IVAN GAEL"},{"name":"BUGINGO IZERE IVY GALBINNNE"},{"name":"MUGISHA GISUBIZO ANAIER"},{"name":"KARANGWA AUBREY GAEL"},{"name":"KARIZA CRESIDA"},{"name":"GIRWENIMANIMANA KUNDWA AMOLA"},{"name":"ASHIMWE SHYAKA BRAVE"},{"name":"NYIRISHEMA ASLAN DARICIS"},{"name":"GISA JAYDEN NICE"},{"name":"MARI SHIRO MIHIGO"},{"name":"IGANZE BARON MANZI"},{"name":"IGANZE EYSE ANGEL SYKAELLA"},{"name":"GANZA HIRWA NATHAN"},{"name":"ISHIMWE SHEMA BRAVAN"},{"name":"NIYOGAKIZA JAYLENE"},{"name":"INEZA GANZA GABY"},{"name":"KAMBILA MAYOBO"},{"name":"GITEGO MERCI PARADISE"},{"name":"RUBONDO MIGUEL IKAZE"},{"name":"ISHYA OWNER GREY"},{"name":"NTWALI K TONNY KADAFFI"}
    ]},
    {"class":"N2","students":[
      {"name":"IMPANO GANZA ELIOR"},{"name":"MWIZA ALIELLA"},{"name":"NIYONSHUTI GIHOZO SAMUEL"},{"name":"GISA KABERA KYLAN"},{"name":"MPANO NADRA AI ZOE"},{"name":"NSHUTI TALENT MOREEN"},{"name":"AKEZA IRADUKUNDA JARIA"},{"name":"NIYIMFASHA ELIOTI TITI"},{"name":"ABIZEYE ANGEL JESCA"},{"name":"RUGERO FOI TYLER"},{"name":"ANAYA SANGWA MAKAYLA"},{"name":"IRAKOZE IHIRWA BRIELLA"},{"name":"NEZERWA ISIMBI ISRA GLEN"},{"name":"MUGISHA YVAN"},{"name":"MUHAWENIMANA BRIAN"},{"name":"IGABE PAISLEY PRIA"},{"name":"hirwa gift comfia"},{"name":"SHIMA ALNO BRAYAN"},{"name":"NEZA DUSHIME YANICK"},{"name":"GABE KARANGWA NAVEEN"},{"name":"SHAMI SHANIA BIANK"},{"name":"GITEGO AMORA PIELLA"},{"name":"IRAKOZE LUCKY LUIC"},{"name":"IMURANI SHARIF"},{"name":"ASHIMWE MAELLE CELECTY"},{"name":"IRAKOZE SONIA"},{"name":"IRUMVA MUGISHA ANNE JOSENNE"}
    ]},
    {"class":"N3","students":[
      {"name":"IMPANO IRIZA GANZA ELIOLLA"},{"name":"MANZI NGENZI THIERY ENZO"},{"name":"NGWIZA OMEGA BONEL"},{"name":"INEZA MIGUEL ERIC BORGE"},{"name":"ASHIMWE CRESSIDE MUTUYIMANA"},{"name":"TONA LILUAUO SAPINA GAVIELLA"},{"name":"UTUJE IGIHOZO IVY NAOME"},{"name":"UWIMANA GANZA"},{"name":"munezero iganze ornella"},{"name":"TIRAN IAN BIGWI"},{"name":"mugirase ineza bonette"},{"name":"AKINEZA AGRIPINE ISHEJA"},{"name":"UWAYO AIME GAEL"},{"name":"nshimiye brian"},{"name":"IZERE RUGAMBA KIAN"},{"name":"KAMIKAZI IANNA"},{"name":"ASHIMWE ADORABLE"},{"name":"CYUSA ALEE @ FRANK"},{"name":"GISA ALNO LUCKY"},{"name":"GISA KABERA KIAN"},{"name":"UWIHIRWE IGIHOZO ANISAA"},{"name":"ISHIMWE SANGWA ELVIN"},{"name":"IRADUKUNDA BENJAMIN"},{"name":"AGAHOZO MEGAN"},{"name":"NKUNDA ELIOT LIAM"},{"name":"NTETE MUSONERA RAYAN"},{"name":"NDANYUNZWE NOLAN"},{"name":"UMUHOZA ENZO CHLOE"},{"name":"RWAGASANA UMWIZA AMOLA"},{"name":"IRISA AMANTA BRUCE"}
    ]},
    {"class":"P1","students":[
      {"name":"IRISA YESA NAYAH"},{"name":"CYUZUZO MUSA"},{"name":"NGABO NSHIME ELLIO"},{"name":"ISHIMWE KELIA"},{"name":"MUTESI IRIS KALLEN"},{"name":"NIYOGAKIZA GAVIN LAGAN"},{"name":"BAHO LIONEL"},{"name":"CYUSA ALLAN RWIBUTSO"},{"name":"UWAYEZU ARCHANGE LOURENZO"},{"name":"UWITUZE ESTHER"},{"name":"ZARIKA ASMA"},{"name":"IGANZE LAVII CHAMU"},{"name":"NTWALI ATONE ELYON"},{"name":"AKARABO CHAILLA OLLA GAELLA"},{"name":"NIYONIRINGIYE EDDY BRUNO"},{"name":"UMWIZA AVIELLA"},{"name":"ISINGINZWE JEREMIE JUNIA"},{"name":"IZERE ISHEJA CAHILLA"},{"name":"INEZA GANZA FEVER"},{"name":"SANO MINEGA KELLAN"},{"name":"IHIRWE KEZA KEILLA"},{"name":"HAKIZIMANA UMWIZA KEILLA"},{"name":"KEZA MUPENZI OLLA KELLYSIE"},{"name":"NSHIMIYE GISA"},{"name":"DUSHIME MPANO KENNY LOICA"},{"name":"KALIZA MWIZA BRIELLA"},{"name":"IGANZE BERNICE HONETTE"},{"name":"IRAGANJE FEZAJEHOVANISE FRANK"},{"name":"IRADUKUNDA PAOLLA"},{"name":"GISA SHAMI SABON"},{"name":"NDIZEYE DANNY"},{"name":"IGENA SACH LAVI"},{"name":"HIRWA AIME CHRISTIAN"},{"name":"ISHEJA ELLA MUGABO"},{"name":"INGABIRE HAPPY CELENE"},{"name":"NIYIFASHA BILLY GODWIN"},{"name":"GAJU JOANNA JADE AUDREY"},{"name":"RWIBUTSO MIGUEL"},{"name":"INEZA NTWALI HOONORE"},{"name":"UWASE ISARO KESSY"},{"name":"IGANZE ANGEL CHRISPER"},{"name":"CYUBAHIRO PRINCE"}
    ]},
    {"class":"P2","students":[
      {"name":"ISIMBI ANNUALITE IRIBAGIZA"},{"name":"INEZA KENNY JOWANNAH"},{"name":"NIYONSHUTI HERO LUCKY"},{"name":"BYIRINGIRO GISA FAUSTINE"},{"name":"CYUSA CLEVER"},{"name":"IRATURINZE MAHORO LOUANGE"},{"name":"UWASE KALIZA GAELLA"},{"name":"RWAGASANA MILLA"},{"name":"KAMANZI ZION IAN"},{"name":"ISHIMWE POLE DERICK"},{"name":"INEZA OLGA SABINE"},{"name":"KUNDWA SHIMWA OLGA"},{"name":"GITEGO MFURAKAZI ELLA TANIA"},{"name":"CYUZUZO AIME BRIAN"},{"name":"GIHOZO AHIRWE HUGUETTE BRIELLA"},{"name":"IRAKOZE KIZA LINDA"},{"name":"ISINGINZWE GANZA AUDREY"},{"name":"RUGIRA INEZA SANO ALIAH"},{"name":"MUGISHA KUNDWA IRIS"},{"name":"NISINGINZWE IRAKOZE PROMISES"},{"name":"ISHIMWE SHYAKA BERTHRA"},{"name":"SHEMA GANZA DERRICK"},{"name":"SHIMWA WINNY AGAPE"},{"name":"DUSABIMANA JEAN"},{"name":"NIYIGENABYOSE NELLY RAYAN"},{"name":"KAYITANKORE BEGAN"},{"name":"ISHIMWE GAD IRIS"},{"name":"RUKUNDO INEZA BEBETO"},{"name":"IZERE AMAN AGREEN"},{"name":"INEZA KUNDWA KESSY"},{"name":"ISHEMARYASE MUKUNZI FEVER"},{"name":"UMWIZA NADIA HOLLY"},{"name":"BYISHIMO GISA PIERRO"},{"name":"HIRWA MILLAN"},{"name":"SHIMWA AVIELLA"},{"name":"AGANZE MARRY HAPPY"},{"name":"IGABE KWITONDA IVAN"}
    ]},
    {"class":"P3A","students":[
      {"name":"NISINGINZWE DAVID"},{"name":"SHAMI LEMMY IVAN"},{"name":"UMUTONIWASE ASIFIWE PIERRINE"},{"name":"KUNDWA ROZA OLGA"},{"name":"RWEMA GABY DUSINGINZWE"},{"name":"IGANZE SHIMWA ELVIS"},{"name":"RUMANZI IAN"},{"name":"AMASHIMWE FISTO"},{"name":"IRAKOZE IAN SEBA"},{"name":"HATEGEKA MUGISHA AXCEL"},{"name":"NIYONTEZE TIMEO"},{"name":"NEZA TONA OLIANKA"},{"name":"INEZA QUENN SANDRWA GATETE"},{"name":"NIMUFASHA INESS GAEL"},{"name":"INEZA ANGEL BRIANETTE"},{"name":"KAYITANKORE FLEX AXENAH"},{"name":"UWASE GITANGAZA GAEL"},{"name":"MUSHIME NGENZI CREDO"},{"name":"KARASIRA HIRWA AHAMUD"},{"name":"IRADUKUNDA CYOMORO PEACE"},{"name":"ISIMBI BIANKA"},{"name":"MUSANGWA IRAN"},{"name":"NIYOMUFASHA FESTOSSO"}
    ]},
    {"class":"P3B","students":[
      {"name":"NSABIMANA NIYO PEACEFUL"},{"name":"NKAKA SHAMI YVAN"},{"name":"GANZA CHRISTIAN"},{"name":"ISHIMWE BRUNO IAN"},{"name":"TUJYINAMA AIME BRUNO"},{"name":"IKUNDABAYO AFISA FRIDAUS"},{"name":"CYOMORO RASHFORD"},{"name":"KIRABO FEZA MUGABO"},{"name":"AGAHOZO GENESIS KAYLA"},{"name":"AGANZE ANGELO"},{"name":"NTWAYINGABO ACBERT GRATHAN"},{"name":"IGANZE KAZE EUNICE"},{"name":"ISHIMWE NIYONDAMYA CLEVER"},{"name":"NIIYOBYIRINGIRO BELYSE"},{"name":"RUKUNDO UWIZERA ALLIANE"},{"name":"KAMARO TEVA LEVIS"},{"name":"INEZA HOLLY NOLAN"},{"name":"KARANGWA MUCYO DYLAN"},{"name":"NISHIMWE ORNELLA"},{"name":"ERIC CYUBAHIRO IZABAYO"},{"name":"ISHIMWE LINAH TONA"},{"name":"SKYLA NGOMBWA GANZA"}
    ]},
    {"class":"P4","students":[
      {"name":"SHEMA ETAM"},{"name":"KWIZERA GAD"},{"name":"CYUSA CHANCE"},{"name":"CYIZA KAI ELLIOT"},{"name":"RUKUNDO MPANO PRINCE"},{"name":"HIRWA MUGABO IAN"},{"name":"ISHIMWE GATETE DYLAN"},{"name":"BYIRINGIRO CALEB"},{"name":"MUCYO JAYDEN LAZIL"},{"name":"CYUSA ELI PROMISES"},{"name":"MUCYO GISLAIN IAN"},{"name":"RUGENERA BRIGHT"},{"name":"AGANZE SAGE HIRWA"},{"name":"ISHIMWE IRAKOZE KEVIN"},{"name":"MURIGANDE ALLAH PRECISE"},{"name":"SHYAKA BRIANE"},{"name":"ISHEJA OWNER SHANIA"},{"name":"INEZA MUGABO LIELLINE"},{"name":"NZISABIRA AKARABO ANAISE"},{"name":"ISIMBI SHIMWA TRECY"},{"name":"KARABO CYNTHIA"},{"name":"IRUMVA UWASE JOYCE"},{"name":"ISHIMWE ABIGAEL QUEEN"},{"name":"BYUKUSENGE JEANETTE KEVIN"},{"name":"IRUMVA CYUZUZO SEPATIQUE"},{"name":"NIYONSHUTI GIHOZO SABRINE"},{"name":"INEZA LUCKY BELYSE HOPE"},{"name":"INEZA ARIELLA KADAFI"},{"name":"UWASE SONIA"},{"name":"ISHIMWE ELLA JOWANNAH"},{"name":"ISHIMWE GWIZA AMINA"},{"name":"LIZA KESSA MINEGA"},{"name":"UWASE BRIELLA"},{"name":"IGIRANEZA SHEMA ESTHER"},{"name":"IRAKOZE REILLA"},{"name":"UMUHOZA ISIMBI JOWANNAH"},{"name":"ISHIMWE BENIGNE"},{"name":"UWAMAHORO ALOYSIE"},{"name":"BWIZA ORNELLA"},{"name":"IRAKOZE RUTH"}
    ]},
    {"class":"P5A","students":[
      {"name":"IRADUKUNDA LINDA HENRIETTE"},{"name":"IRAKOZE HAPPY BELIEVE"},{"name":"CYUSA SHIMWA NOLAN"},{"name":"NTWALI VICKY HUGU"},{"name":"IRENE TESSY KADAFI"},{"name":"IMPANONZIZA ALLIANA DIGNE"},{"name":"ISHIMWE NELLY SCOVIA"},{"name":"AGIRANEZA NTWALI SAMANTH"},{"name":"UMUHOZA NADINE"},{"name":"NTWALI MANZI FRANK"},{"name":"NTWALI LOGAN KALE"},{"name":"KANIMBA WILSON BOY"},{"name":"DUSHIME JEAN BOY"},{"name":"UWIZEYE FAIDA"},{"name":"NDAGIJIMANA AKARABO NEEMA"},{"name":"KABAYIZA ORNELLA CHLOE"},{"name":"IRAKOZE CELECTY CLETY"},{"name":"NIYONGABO CONSTANT"},{"name":"ISHIMWE DARMELLA"},{"name":"CYUZUZO NTWALI GAVIN"},{"name":"ISHIMWE PACIFIQUE"},{"name":"UMUTONIWASE MPANO GADIELLA"},{"name":"IRASUBIZA KELLY"},{"name":"AGAHOZO LANI"},{"name":"MBABAZI ESTHER"},{"name":"UWASE SAMANTHA"},{"name":"HIRWA ELLA GISLAIN"},{"name":"DUSHIME AIME CHRISTIAN"},{"name":"GISUBIZO MUGABE JONATHAN"},{"name":"CYOMORO LUCKY"},{"name":"NSHUTI GANZA HONORE"},{"name":"ASHIMWE BIENVENE CHRISTIAN"},{"name":"SHIMWE MUCYO HERITIE"},{"name":"MUMARARUNGU SANYU"},{"name":"MUGISHA IAN LEG"}
    ]},
    {"class":"P5B","students":[
      {"name":"HIRWA KELLY"},{"name":"IRATUZI EMMY BRUNO VALENS"},{"name":"INEZA KING BRAIN"},{"name":"IRAKOZE BERITH"},{"name":"KANIMBA ANET GATESI"},{"name":"IRAKOZE SIFA DEBORAH"},{"name":"INEZA SHIMA KEILLA"},{"name":"ISIMBI DEBORAH"},{"name":"USANASE NICOLE"},{"name":"SHAMI NELLY PHILIPE"},{"name":"ISHIMWE HIRWA LIVENS"},{"name":"HIRWA GAB KENZO"},{"name":"MUGISHA AMIN"},{"name":"MUGISHA TURAKWISHIMIYE"},{"name":"IRINATWE SHYAKA BRINO"},{"name":"NIWEMFURA GANZA LAYN"},{"name":"MUCYO YVAN"},{"name":"IRANZI GISA KEVIN"},{"name":"NIYOBYOSE HIMBANZWE EZEKIEL"},{"name":"UBUNTUBWIMANA ISHEJA"},{"name":"IRAKOZE BENITHA"},{"name":"SONGA MINEGA KENETH"},{"name":"INEZAYASE PARFETTE"},{"name":"RUGIRA GISA ALAPH A"},{"name":"BARAKA ASMA"},{"name":"CYIZERE CYIZA BRIAN"},{"name":"DUSABE KUNZWA KAERAN"},{"name":"HIRWA YVAN"},{"name":"HABINEZA HIRWA HUGE JESSY"},{"name":"INKINDI TETA TANIA"},{"name":"AGASARO ORNELLA"}
    ]},
    {"class":"P6A","students":[
      {"name":"UWASE DIVINE"},{"name":"IGIHOZO BLENDAH JOLIE"},{"name":"MUTABAZI KEZA RACHEL"},{"name":"IRAKOZE RAISA"},{"name":"IRADUKUNDA MUTAKO YVONNE"},{"name":"IGIRANEZA GLORIA"},{"name":"GANZA GAD"},{"name":"BATETE EDITHA"},{"name":"INEZA KALIZA FIDELITE"},{"name":"ISINGIZWE CHRISTIAN"},{"name":"MUNEZERO FRED"},{"name":"NKUNDUMPOZA FERDINAND KASUSA"},{"name":"NKUNDUMPOZA IVAN KASUSA"},{"name":"RUTAYISIRE IKIREZI OLGA"},{"name":"GISA LIKA ELIO"},{"name":"INEZA UWASE BRENDAH"},{"name":"IRAKOZE UMURERWA PEACE"},{"name":"TUYISHIME BRUCE"},{"name":"INEZA NSHUTI NESTO"},{"name":"IRAKOZE KABEHO GRADY"},{"name":"MURIGANDE PROMISES"},{"name":"IMENA MANZI TRESOR"},{"name":"IRAKOZE CHRISTIAN"},{"name":"KEZA NADIA"},{"name":"MUGISHA KEVIN SAMUEL"},{"name":"GIHOZO HERNIETTE DANIELLA"},{"name":"AKARIZAMUHIRE ORNELLA"},{"name":"MUGISHA ENOCK"},{"name":"ISHIMWE TETA DARLENE"},{"name":"IHIRWE SHALVE ALDO"}
    ]},
    {"class":"P6B","students":[
      {"name":"BRAVE ITANGISHAKA"},{"name":"SHIMIRWA SERGE BERNUS"},{"name":"ISIMBI NELLY GIFT"},{"name":"AGASARO ISIMBI ORNELLA"},{"name":"NIYONSHUTI GIFT SAVIOUR"},{"name":"IRADUKUNDA ATETE NEILLA"},{"name":"IRIHOSE MEGHAN"},{"name":"IRAKOZE EMMANUELLA VALOISE"},{"name":"AKARIZA JAMVIER"},{"name":"SHEMA CALVIN"},{"name":"CYUSA RUGAMBA BERNABE"},{"name":"TWIZEYIMANA BONNY"},{"name":"DUSABE SHIMWA CHRISLEY"},{"name":"IRASUBIZA JEAN DE DIEN"},{"name":"ISINGINZWE ALNO"},{"name":"NTWALI FISTO"},{"name":"GIRANEZA MUGABO YANICK"},{"name":"NTWALI KELVIN GIFT"},{"name":"IGANZE SHAMI KENNY"},{"name":"KEZA OLLA"},{"name":"IRAKOZE GISELLE"},{"name":"NSABIMANA MUTUZO BONCOEUR"},{"name":"INEZA KIIZA LINAH"},{"name":"ABBEY ISHEJA KALE"},{"name":"HAKUZIAMANA IHAME ROBERTO"},{"name":"INEZA BLESSING CHAILLA"},{"name":"AGAHOZO BUTERA NOLLAN"},{"name":"ASHIMWE MUKUNZI AIME DARISIA"},{"name":"INEZA NAZINDA BETTY KETTY QUEEN"},{"name":"MUGISHA EDSON JARVIS"},{"name":"TUYIZERE ERIC"},{"name":"INEZA MUGISHA RONALD"}
    ]}
  ]
};

function splitName(full) {
  const clean = String(full || '').trim().replace(/\s+/g, ' ');
  const parts = clean.split(' ');
  if (parts.length === 1) return { firstName: parts[0], lastName: '-' };
  return { firstName: parts[0], lastName: parts.slice(1).join(' ') };
}

function classOrder(name) {
  const m = String(name).toUpperCase().match(/([NP])\s*(\d+)([A-Z]?)/);
  if (!m) return 999;
  const base = (m[1] === 'N' ? 0 : 100) + Number(m[2]) * 10;
  const suffix = m[3] ? (m[3].charCodeAt(0) - 64) : 0;
  return base + suffix;
}

async function run() {
  await mongoose.connect(config.mongoUri);
  console.log('Connected');

  const branch = await Branch.findOne({ code: 'GISOZI' });
  if (!branch) throw new Error('GISOZI branch not found. Run migrate:branches first.');

  const yearName = process.env.ACADEMIC_YEAR || '2026';
  const term = process.env.TERM || 'Term 1';

  let year = await AcademicYear.findOne({ branch: branch._id, name: yearName });
  if (!year) {
    year = await AcademicYear.create({
      branch: branch._id,
      name: yearName,
      isActive: true,
      terms: [{ name: 'Term 1' }, { name: 'Term 2' }, { name: 'Term 3' }],
    });
    console.log('Created academic year:', yearName);
  } else {
    console.log('Using academic year:', yearName);
  }

  let createdClasses = 0;
  let createdStudents = 0;
  let skippedStudents = 0;

  for (const group of DATA.classes) {
    const name = String(group.class).trim().toUpperCase();
    const level = name.startsWith('N') ? 'NURSERY' : 'PRIMARY';
    let cls = await SchoolClass.findOne({ branch: branch._id, name });
    if (!cls) {
      cls = await SchoolClass.create({ branch: branch._id, name, level, order: classOrder(name), status: 'ACTIVE' });
      createdClasses++;
      console.log('Created class:', name);
    }

    for (const s of group.students) {
      const full = String(s.name || '').trim().replace(/\s+/g, ' ');
      if (!full) continue;
      const { firstName, lastName } = splitName(full);
, 'i'),
        class: cls._id,
        academicYear: year._id,
        term,
      });
      if (existing) { globalThis.__gisoziSeen.add(key); skippedStudents++; continue; }
      globalThis.__gisoziSeen.add(key);

      const y = new Date().getFullYear();
      const studentId = `STU-${y}-${pad(await nextSequence('student'), 4)}`;
      await Student.create({
        branch: branch._id,
        studentId,
        firstName,
        lastName,
        gender: 'MALE', // default; can be edited later
        class: cls._id,
        academicYear: year._id,
        term,
        status: 'ACTIVE',
        isNewcomer: false,
        eatsAtSchool: false,
      });
      createdStudents++;
    }
  }

  console.log(`Done. Classes created: ${createdClasses}. Students created: ${createdStudents}. Skipped (already existed): ${skippedStudents}.`);
  await mongoose.disconnect();
}

run().catch((e) => { console.error(e); process.exit(1); });
