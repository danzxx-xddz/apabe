const TelegramBot = require('node-telegram-bot-api');
const axios = require('axios');
const cheerio = require('cheerio');
const fs = require('fs');
const path = require('path');

// ================= KONFIGURASI =================
const BOT_TOKEN = process.env.BOT_TOKEN || 'OTI2Nzc3MTU3NTpBQUhrd0JLNnN5dmZvWDFycXYxUG40TXFCUjU0bVBaazljRQ==';
const OWNER_ID = Number(process.env.OWNER_ID) || 6621286522;
const COOLDOWN_JAM = 24; // Durasi anti double-claim per user (dalam jam)
// ===============================================

if (!BOT_TOKEN) {
  console.error('[FATAL] BOT_TOKEN belum diatur! Isi melalui GitHub Secrets atau environment variable.');
  process.exit(1);
}

// Inisialisasi bot dengan IPv4 (family: 4) untuk mencegah EFATAL/ETIMEDOUT di Node.js 20+
const bot = new TelegramBot(BOT_TOKEN, {
  polling: {
    autoStart: false,
    params: { timeout: 10 }
  },
  request: {
    agentOptions: {
      keepAlive: true,
      family: 4
    }
  }
});

const DB_PATH = path.join(__dirname, 'database', 'gacha.json');

// Daftar sumber situs nomor gratis Indo (+62) & Laos (+856)
const TARGET_SOURCES = [
  { negara: 'Indo', kode: '+62', url: 'https://tiger-sms.com/free/indonesia' },
  { negara: 'Indo', kode: '+62', url: 'https://quackr.io/temporary-numbers/indonesia' },
  { negara: 'Indo', kode: '+62', url: 'https://pvapins.com/free-numbers/indonesia' },
  { negara: 'Laos', kode: '+856', url: 'https://temp-number.com/countries/laos' },
  { negara: 'Laos', kode: '+856', url: 'https://pvapins.com/free-numbers/laos' }
];

// ================= MANAJEMEN DATABASE JSON =================
function loadDB() {
  const dir = path.dirname(DB_PATH);
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
  if (!fs.existsSync(DB_PATH)) {
    const init = { stok: [], claimed: {}, history: [] };
    fs.writeFileSync(DB_PATH, JSON.stringify(init, null, 2));
    return init;
  }
  return JSON.parse(fs.readFileSync(DB_PATH, 'utf-8'));
}

fungsi  saveDB ( data )  {
  fs.writeFileSync ( DB_PATH , JSON.stringify ( data , null , 2 ) ) ;​​​​
}

// ================= SCRAPER MULTI-WEBSITE =================
 fungsi  asinkron scrapeFreeNumbers ( )  {
  const  db = loadDB ( ) ;
  let  baruDitambahkan = 0 ;
  const  logSumber = [ ] ;

  const  requests = TARGET_SOURCES.map ( async ( src ) = >  {​
    mencoba  {
      const  {  data : html  } = await  axios . get ( src . url , {
        batas waktu : 12000 ,
        judul : {
          'Agen Pengguna' :
            'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, seperti Gecko) Chrome/124.0.0.0 Safari/537.36' ,
          'Terima-Bahasa' : 'en-US,en;q=0.9'
        }
      } ) ;

      const  $ = ceria . memuat ( html ) ;
      const  pageText = $ ( 'body' ) . text ( ) ;

      konstanta  regex =
        src.kode === ' +62 '
          ? /\+62[\s-]?\d{2,4}[\s-]?\d{3,4}[\s-]?\d{3,5}/g
          : /\+856[\s-]?\d{2}[\s-]?\d{3,4}[\s-]?\d{3,4}/g ;

      const  matches = pageText.match ( regex ) || [ ] ;​​
      const  uniqueNumbers = [ ... new  Set ( matches . map ( ( n ) => n . replace ( /[\s-]/g , '' ) ) ) ] ;

      misalkan  countSite = 0 ;
      untuk  ( konstanta  nomor  dari  uniqueNumbers )  {
        if (nomor.length >= 11 && nomor.length <= 15 && !db.history.includes(nomor)) {
          db.stok.push({
            negara: src.negara,
            nomor,
            sumber: src.url,
            waktuGrab: new Date().toLocaleString('id-ID', { timeZone: 'Asia/Jakarta' })
          });
          db.history.push(nomor);
          baruDitambahkan++;
          countSite++;
        }
      }
      logSumber.push(`• ${new URL(src.url).hostname} (${src.negara}): +${countSite} baru`);
    } catch (err) {
      logSumber.push(`• ${new URL(src.url).hostname} (${src.negara}): Gagal (${err.response?.status || err.code})`);
    }
  });

  await Promise.allSettled(requests);
  saveDB(db);
  return { baruDitambahkan, totalStok: db.stok.length, logSumber };
}

// ================= COMMAND HANDLER =================

bot.onText(/\/start/, (msg) => {
  const db = loadDB();
  const teks =
    `*BOT GACHA NOKOS INDO / LAOS*\n\n` +
    `Stok tersedia saat ini: *${db.stok.length} nomor*\n\n` +
    `*Menu Member:*\n` +
    `/gacha - Ambil 1 nomor acak\n` +
    `/stok - Cek rincian stok negara\n` +
    `/ceksms <nomor> - Cek tautan inbox OTP\n\n` +
    `*Menu Owner:*\n` +
    `/grab - Tarik nomor baru dari website\n` +
    `/reset - Reset daftar klaim user`;

  bot.sendMessage(msg.chat.id, teks, { parse_mode: 'Markdown' });
});

// Command /grab (Khusus Owner)
bot.onText(/\/grab/, async (msg) => {
  if (msg.from.id !== OWNER_ID) {
    return bot.sendMessage(msg.chat.id, 'Command ini khusus Owner.');
  }

  const waitMsg = await bot.sendMessage(msg.chat.id, 'Sedang memindai website sumber nomor...');
  const hasil = await scrapeFreeNumbers();

  const laporan =
    `*HASIL SCRAPE SELESAI*\n\n` +
    `${hasil.logSumber.join('\n')}\n\n` +
    `Nomor baru masuk: *${hasil.baruDitambahkan}*\n` +
    `Total stok siap gacha: *${hasil.totalStok}*`;

  bot.editMessageText(laporan, {
    chat_id: msg.chat.id,
    message_id: waitMsg.message_id,
    parse_mode: 'Markdown'
  });
});

// Command /gacha (Anti Double-Claim dengan Cooldown)
bot.onText(/\/gacha/, (msg) => {
  const userId = String(msg.from.id);
  const chatId = msg.chat.id;
  const db = loadDB();

  if (db.claimed[userId]) {
    const selisihJam = (Date.now() - db.claimed[userId].timestamp) / (1000 * 60 * 60);
    if (selisihJam < COOLDOWN_JAM) {
      const sisaJam = Math.ceil(COOLDOWN_JAM - selisihJam);
      return bot.sendMessage(
        chatId,
        `Kamu sudah mengambil nomor (${db.claimed[userId].nomor}).\nTunggu *${sisaJam} jam* lagi untuk gacha berikutnya.`,
        { parse_mode: 'Markdown' }
      );
    }
  }

  if (db.stok.length === 0) {
    return bot.sendMessage(chatId, 'Stok nomor kosong. Jalankan /grab terlebih dahulu.');
  }

  const idx = Math.floor(Math.random() * db.stok.length);
  const hadiah = db.stok.splice(idx, 1)[0];

  db.claimed[userId] = {
    nomor: hadiah.nomor,
    negara: hadiah.negara,
    sumber: hadiah.sumber,
    timestamp: Date.now()
  };
  saveDB(db);

  const pesanMenang =
    `*GACHA BERHASIL*\n\n` +
    `• Negara: *${hadiah.negara}*\n` +
    `• Nomor: \`${hadiah.nomor}\`\n` +
    `• Inbox Web: ${hadiah.sumber}\n` +
    `• Sisa Stok: ${db.stok.length}\n\n` +
    `Gunakan \`/ceksms ${hadiah.nomor}\` atau buka tautan inbox di atas untuk melihat kode OTP.`;

  if (msg.chat.type !== 'private') {
    bot.sendMessage(msg.from.id, pesanMenang, { parse_mode: 'Markdown' }).catch(() => {});
    return bot.sendMessage(chatId, `Nomor *${hadiah.negara}* berhasil diklaim dan dikirim ke chat pribadi kamu.`, {
      parse_mode: 'Markdown'
    });
  }

  bot.sendMessage(chatId, pesanMenang, { parse_mode: 'Markdown' });
});

// Command /stok
bot.onText(/\/stok/, (msg) => {
  const db = loadDB();
  if (db.stok.length === 0) {
    return bot.sendMessage(msg.chat.id, 'Stok saat ini kosong (0 nomor).');
  }

  const rekap = db.stok.reduce((acc, item) => {
    acc[item.negara] = (acc[item.negara] || 0) + 1;
    return acc;
  }, {});

  let teks = `*STOK TERSEDIA (${db.stok.length})*\n\n`;
  for (const [neg, jml] of Object.entries(rekap)) {
    teks += `• ${neg}: *${jml}* nomor\n`;
  }
  bot.sendMessage(msg.chat.id, teks, { parse_mode: 'Markdown' });
});

// Command /ceksms <nomor>
bot.onText(/\/ceksms(?:\s+(.+))?/, (msg, match) => {
  const nomorInput = match[1]?.trim().replace(/[\s-]/g, '');
  if (!nomorInput) {
    return bot.sendMessage(msg.chat.id, 'Format: `/ceksms +628123456789`', { parse_mode: 'Markdown' });
  }

  const cleanDigits = nomorInput.replace('+', '');
  const kodeNegara = cleanDigits.startsWith('856') ? 'laos' : 'indonesia';

  const directLinks = [
    `https://tiger-sms.com/free/${kodeNegara}/${cleanDigits}`,
    `https://quackr.io/temporary-numbers/${kodeNegara}/${cleanDigits}`,
    `https://temp-number.com/temporary-numbers/${kodeNegara}/${cleanDigits}/1`
  ];

  bot.sendMessage(
    msg.chat.id,
    `*CEK KOTAK MASUK OTP*\nNomor: \`${nomorInput}\`\n\n` +
      `Buka tautan sesuai sumber nomor untuk melihat SMS masuk:\n` +
      `1. ${directLinks[0]}\n` +
      `2. ${directLinks[1]}\n` +
      `3. ${directLinks[2]}`,
    { parse_mode: 'Markdown', disable_web_page_preview: true }
  );
});

// Command /reset (Khusus Owner)
bot.onText(/\/reset/, (msg) => {
  if (msg.from.id !== OWNER_ID) return;
  const db = loadDB();
  db.claimed = {};
  saveDB(db);
  bot.sendMessage(msg.chat.id, 'Daftar anti double-claim berhasil di-reset.');
});

// ================= ERROR & SHUTDOWN HANDLER =================

bot.on('polling_error', (err) => {
  console.error(`[Polling Error] ${err.code || 'UNKNOWN'}: ${err.message}`);
});

bot.on('error', (err) => {
  console.error(`[Bot Error] ${err.message}`);
});

// Hentikan polling dengan bersih saat sesi GitHub Actions mencapai batas timeout
const shutdown = async (signal) => {
  console.log(`\nMenerima sinyal ${signal}, menghentikan polling bot...`);
  try {
    await bot.stopPolling();
  } catch (_) {}
  process.exit(0);
};

process.once('SIGINT', () => shutdown('SIGINT'));
process.once('SIGTERM', () => shutdown('SIGTERM'));

// ================= STARTUP =================
(async () => {
  try {
    await bot.deleteWebHook();
    await bot.startPolling();
    const me = await bot.getMe();
    console.log(`Bot @${me.username} berhasil terhubung (IPv4) dan polling aktif.`);
  } catch (err) {
    console.error('[Startup Error] Gagal memulai bot:', err.message);
    process.exit(1);
  }
})();
