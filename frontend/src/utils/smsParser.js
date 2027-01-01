import { toYMD, todayYMD } from './dates.js';
/**
 * Smart Bank SMS & Push Notification Parser
 * Intelligently extracts Amount, Type (Debit/Credit), Merchant, Date,
 * Bank Name, and Account/Card hints from Sri Lankan & global bank SMS alerts.
 */

// Currency before or after amount (e.g., "LKR 4,500.00", "Rs.1,250/-", "4,500.00 LKR", "$24.99")
// A code must not be the end of a word: "paid chauffeur 3000" is not EUR 3000.
const CODES = 'LKR|Rs\\.?|SLR|USD|EUR|GBP|AED|SGD|INR|AUD|CAD|JPY|CHF|THB|MYR|CNY|HKD|NZD|QAR|SAR|KWD|OMR|BHD|MVR';
const NUMBER = '([\\d,]+(?:\\.\\d{1,2})?)';
const CURRENCY_PREFIX_REGEX = new RegExp(`(?:^|[^A-Za-z])(${CODES}|(?:US|AU|CA|NZ|HK|S|A|C)?\\$|[€£₹¥])\\s*${NUMBER}(?:\\/-)?`, 'i');
// Some banks leave out the space: "debited byRs.500.00", "forLKR 500.00".
const GLUED_CURRENCY_REGEX = /([a-z])(Rs|LKR|USD|EUR|GBP|AED|SGD|INR|AUD|CAD)(?=\.?\s*\d)|([A-Z])(RS)(?=\.\s*\d)/g;
const CURRENCY_SUFFIX_REGEX = new RegExp(`${NUMBER}\\s*(${CODES})(?![A-Za-z])`, 'i');
const AMOUNT_FALLBACK_REGEX = /\b([\d,]+\.\d{2})\b/;

// How a currency may be written -> its 3-letter code. Anything else is already a code.
const CURRENCY_CODES = {
  RS: 'LKR', SLR: 'LKR', $: 'USD', US$: 'USD', S$: 'SGD', A$: 'AUD', AU$: 'AUD', C$: 'CAD', CA$: 'CAD',
  NZ$: 'NZD', HK$: 'HKD', '€': 'EUR', '£': 'GBP', '₹': 'INR', '¥': 'JPY',
};
function currencyCode(written) {
  const c = written.toUpperCase().replace(/\.$/, '');
  return CURRENCY_CODES[c] || c || 'LKR';
}

// A message that carries a one-time password. It must contain the code itself:
// real payment alerts often end with "Never share your OTP with anyone".
const OTP_NAME = '(?:otp|one[- ]?time[- ]?(?:password|passcode|pin|code)|verification code)(?:\\s*\\(\\s*otp\\s*\\))?(?:\\s+(?:code|number|no))?';
const OTP_CODE = '(?:\\d{3}[ -]\\d{3}|\\d{4,8})(?![.,]?\\d)';
const SAME_SENTENCE = '(?:(?!\\.\\s).)';
const OTP_REGEXES = [
  // "OTP is: 482913", "OTP 482913" (a bare dash only before 6 digits: "OTP - 1959" is a hotline)
  new RegExp(`\\b${OTP_NAME}\\s*(?:is\\s*[:=]?|[:=]|-(?=\\s*\\d{6}\\b))?\\s*${OTP_CODE}`, 'i'),
  // "OTP for the purchase of LKR 9,999.00 at DARAZ is 482913"
  new RegExp(`\\b${OTP_NAME}\\s+(?:for|to)\\s+(?!any)${SAME_SENTENCE}{0,160}?(?:\\bis\\b\\s*[:=]?|[:=])\\s*${OTP_CODE}`, 'i'),
  // "482913 is your OTP", "Use 482913 as OTP"
  new RegExp(`\\b${OTP_CODE}\\s+(?:is|as)\\s+(?:\\w+\\s+){0,3}?${OTP_NAME}\\b`, 'i'),
];

// Advice says nothing about what happened: "If declined, call ...", "For unsuccessful transfers call ...".
const ADVICE = new RegExp(`\\b(?:(?:if|in case)\\b|for (?:failed|unsuccessful|rejected|declined) \\w+ (?:call|contact|dial|visit)\\b|(?:unsuccessful|failed|declined) \\w+:|report (?:any )?(?:failed|declined|unsuccessful)\\b)${SAME_SENTENCE}*`, 'gi');
// Nor do promises and denials.
const NOT_FACTS = [
  ADVICE,
  /\b(?:any|no) (?:(?:amount|money) (?:(?:was|is|has been) )?(?:debited|deducted|charged)|(?:debited|deducted|charged) amount)\b/gi,
  /\bamount (?:debited|deducted|charged)(?= (?:will|shall)\b)/gi,
  /\b(?:refund |reversal )?(?:will|shall|to) be (?:\w+ )?(?:refunded|reversed|credited|returned|processed|debited|deducted|charged|withdrawn)\b/gi,
  /\b(?:not|never) (?:be |been )?(?:debited|deducted|charged|credited|paid|withdrawn|successful)\b/gi,
];
const MONEY_MOVED = /\b(?:debited|deducted|charged|credited|withdrawn|refund|refunded|reversal|reversed|returned|deposited|cash ?back|paid|spent|successful|(?:sent|received) (?:LKR|Rs)\b)/i;
const PAYMENT = '(?:transaction|txn|payment|purchase|transfer|withdrawal)';
// "Authenticated with OTP 482913" describes a finished payment.
const OTP_USED = new RegExp(`\\b(?:authenticated|verified|approved|authori[sz]ed|confirmed) (?:with|using|by|via) (?:an? |your |the )?${OTP_NAME}\\s*(?:no\\.?|:)?\\s*${OTP_CODE}`, 'gi');
const FAILED_REGEXES = [
  /\b(?:declined|denied|unsuccessful|unable to process|insufficient (?:funds|balance))\b/i,
  /\bnot (?:been )?(?:successful|completed|processed|approved)\b(?! by you)/i,
  /\b(?:could not|couldn't|cannot|can't) be (?:processed|completed|approved|debited|charged|credited|paid|withdrawn)\b/i,
  /\b(?:has|have|was|is|been) (?:failed|rejected)\b/i,
  new RegExp(`\\b(?:failed|rejected) ${PAYMENT}\\b`, 'i'),
  new RegExp(`\\b${PAYMENT}\\b${SAME_SENTENCE}{0,120}?\\b(?:failed|rejected)\\b`, 'i'),
];

/** The message without advice and promises, one sentence per ". ". */
function factsOf(text) {
  // "Rs. 750" must not look like the end of a sentence.
  const sentences = text.replace(/\bRs\.\s*/gi, 'Rs ').replace(/\s*[\r\n]+\s*/g, '. ').replace(/\s+/g, ' ');
  return NOT_FACTS.reduce((rest, re) => rest.replace(re, ' '), sentences);
}

// Money in, despite "paid" or "debited". The user must be the one who was paid
// ("bill got paid 4500" is an expense), and the return must have happened.
const GOT_PAID_REGEX = /^\s*(?:just )?got paid\b|\b(?:i|we)(?:'ve| have)? (?:just )?(?:got|been|was|were) paid\b/i;
const MONEY = `(?:(?:${CODES}|[$€£₹¥])\\s*[\\d,.]*\\d|\\d[\\d,.]*\\s*(?:${CODES}))`;
const TO_ACCOUNT = '(?:your |my |the )?(?:\\w+ )?(?:a\\/c|ac|acct|account|card|wallet)';
const RETURNED_REGEXES = [
  new RegExp(`${MONEY} (?:debited (?:on \\S+ )?)?(?:was |has been |have been )?returned to ${TO_ACCOUNT}\\b(?!${SAME_SENTENCE}*\\bfrom )`, 'i'),
  new RegExp(`${MONEY} debited\\b${SAME_SENTENCE}{0,80}\\b(?:was|has been|have been) (?:reversed|refunded)\\b`, 'i'),
];
const isMoneyIn = (facts) => (GOT_PAID_REGEX.test(facts) && !/\b(?:spent|bought)\b/i.test(facts)) || RETURNED_REGEXES.some((re) => re.test(facts));

/** Why a message must not become a transaction, or '' when it may. */
function notAPayment(text) {
  // "Rs. 750" must not look like the end of a sentence.
  const message = text.replace(/\bRs\.\s*/gi, 'Rs ').replace(/[ \t]+/g, ' ');
  const oneLine = message.replace(/\s+/g, ' ').replace(OTP_USED, ' ');
  const facts = factsOf(text);
  // "LKR 2,340 debited. Authenticated with OTP 482913" is a real payment.
  if (!/\b(?:debited|credited|withdrawn)\b/i.test(facts) && OTP_REGEXES.some((re) => re.test(oneLine))) {
    return 'This is a one-time password message, not a payment. Nothing was added.';
  }
  const sentences = message.replace(/\s*[\r\n]+\s*/g, '. ');
  // Checked before removal too: "could not be debited" is both a failure and a non-fact.
  const withoutAdvice = sentences.replace(ADVICE, ' ');
  if (!MONEY_MOVED.test(facts) && FAILED_REGEXES.some((re) => re.test(withoutAdvice))) {
    return 'This payment did not go through, so nothing was added.';
  }
  return '';
}

// Known Sri Lankan & International Bank aliases for smart account matching
const BANK_ALIASES = [
  { keywords: ['combank', 'commercial bank', 'com bank', 'flash'], label: 'Commercial Bank', matchTokens: ['commercial', 'combank', 'flash'] },
  { keywords: ['sampath', 'vishwa', 'wePay'], label: 'Sampath Bank', matchTokens: ['sampath', 'vishwa'] },
  { keywords: ['hnb', 'hatton national', 'solo'], label: 'HNB', matchTokens: ['hnb', 'hatton'] },
  { keywords: ['boc', 'bank of ceylon', 'b app'], label: 'BOC', matchTokens: ['boc', 'ceylon'] },
  { keywords: ['peoples bank', "people's bank", 'people wave'], label: "People's Bank", matchTokens: ['people', 'peoples'] },
  { keywords: ['ntb', 'nations trust', 'frimi', 'amex'], label: 'Nations Trust / FriMi', matchTokens: ['ntb', 'nations', 'frimi', 'amex'] },
  { keywords: ['seylan'], label: 'Seylan Bank', matchTokens: ['seylan'] },
  { keywords: ['dfcc'], label: 'DFCC Bank', matchTokens: ['dfcc'] },
  { keywords: ['ndb', 'neao'], label: 'NDB Bank', matchTokens: ['ndb'] },
  { keywords: ['pan asia', 'pabc'], label: 'Pan Asia Bank', matchTokens: ['pan asia', 'pabc'] },
  { keywords: ['hsbc'], label: 'HSBC', matchTokens: ['hsbc'] },
  { keywords: ['standard chartered', 'scb'], label: 'Standard Chartered', matchTokens: ['standard chartered', 'scb'] },
  { keywords: ['cargills bank'], label: 'Cargills Bank', matchTokens: ['cargills'] },
  { keywords: ['genie', 'dialog finance'], label: 'Dialog Genie', matchTokens: ['genie', 'dialog'] },
  { keywords: ['helapay', 'hela pay'], label: 'HelaPay', matchTokens: ['helapay', 'hela'] },
];

// Debit vs Credit detection keywords
const DEBIT_KEYWORDS = [
  'debited', 'debit', 'spent', 'paid', 'purchase', 'purchased', 'withdrawn', 'withdrawal',
  'sent', 'charged', 'pos transaction', 'pos txn', 'transfer to', 'transferred to',
  'bill payment', 'payment of', 'atm withdrawal', 'deducted', 'used for', 'lankaqr'
];

const CREDIT_KEYWORDS = [
  'credited', 'credit', 'received', 'deposited', 'refund', 'refunded', 'reversal', 'added',
  'salary', 'transfer from', 'transferred from', 'cash back', 'cashback', 'inward remittance',
  'ceft credit', 'slips credit', 'interest credited', 'dividend', 'earned', 'got paid', 'income', 'bonus'
];

const SPOKEN_SMALL = {
  zero: 0, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9,
  ten: 10, eleven: 11, twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16,
  seventeen: 17, eighteen: 18, nineteen: 19, twenty: 20, thirty: 30, forty: 40, fifty: 50,
  sixty: 60, seventy: 70, eighty: 80, ninety: 90
};

const SPOKEN_SCALES = {
  hundred: 100,
  thousand: 1000,
  lakh: 100000,
  lakhs: 100000,
  million: 1000000
};

/**
 * Convert spoken number sequences (e.g. "two thousand five hundred", "15 hundred") into digits
 */
export function normalizeSpokenNumbers(input) {
  if (!input || typeof input !== 'string') return '';
  // First handle "<digits> thousand/hundred/lakh" e.g. "2 thousand 500" or "3.5 thousand"
  let text = input.replace(/\b(\d+(?:\.\d+)?)\s+(thousand|hundred|lakh|lakhs|million)\b/gi, (_, num, scale) => {
    const mult = SPOKEN_SCALES[scale.toLowerCase()] || 1;
    return String(Math.round(parseFloat(num) * mult));
  });

  const tokens = text.split(/(\s+)/);
  let out = [];
  let currentTotal = 0;
  let currentChunk = 0;
  let inNumber = false;

  const flushNumber = () => {
    if (inNumber) {
      const val = currentTotal + currentChunk;
      if (val > 0) out.push(String(val));
      currentTotal = 0;
      currentChunk = 0;
      inNumber = false;
    }
  };

  for (let i = 0; i < tokens.length; i++) {
    const tok = tokens[i];
    if (/^\s+$/.test(tok)) {
      if (!inNumber) out.push(tok);
      continue;
    }
    const clean = tok.toLowerCase().replace(/[^a-z0-9]/g, '');
    if (clean === 'and' && inNumber) {
      continue;
    }
    if (Object.prototype.hasOwnProperty.call(SPOKEN_SMALL, clean)) {
      currentChunk += SPOKEN_SMALL[clean];
      inNumber = true;
    } else if (Object.prototype.hasOwnProperty.call(SPOKEN_SCALES, clean)) {
      const mult = SPOKEN_SCALES[clean];
      if (!inNumber) currentChunk = 1;
      if (mult === 100) {
        currentChunk = (currentChunk || 1) * 100;
      } else {
        currentTotal += (currentChunk || 1) * mult;
        currentChunk = 0;
      }
      inNumber = true;
    } else if (inNumber && /^\d+$/.test(clean)) {
      currentChunk += parseInt(clean, 10);
    } else {
      if (inNumber) {
        flushNumber();
        out.push(' ');
      }
      out.push(tok);
    }
  }
  flushNumber();
  return out.join('').replace(/\s+/g, ' ').trim();
}

/**
 * Clean up extracted merchant string
 */
function cleanMerchant(str) {
  if (!str) return '';
  let m = str.trim();
  m = m.replace(/^(at|to|for|from|via|in|by)\s+/i, '');
  m = m.replace(/\s+(on|at|ref|txn|via|with|using|available|avail|avl|bal|balance|card|a\/c|acct|ending|dated|dt)\b.*$/i, '');
  m = m.replace(/[.,;:*#/-]+$/, '');
  m = m.replace(/\s+/g, ' ').trim();
  if (m === m.toUpperCase() && m.length > 3) {
    m = m.split(' ').map(w => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase()).join(' ');
  }
  return m;
}

/**
 * Parse an SMS, voice dictation transcript, or clipboard message
 * @param {string} text - Raw SMS or spoken string
 * @param {Array} accounts - Optional list of user accounts to auto-match
 * @returns {object} Extracted transaction details
 */
export function parseBankSMS(text, accounts = []) {
  if (!text || typeof text !== 'string') {
    return { success: false, error: 'Empty message text' };
  }

  // Checked on the original text: the next step turns "One Time" into "1 Time".
  const blocked = notAPayment(text);
  if (blocked) return { success: false, blocked: true, error: blocked };

  const normalizedText = normalizeSpokenNumbers(text);
  const cleanText = normalizedText.replace(/[\r\n]+/g, ' ')
    .replace(GLUED_CURRENCY_REGEX, (_, a, code, b, rs) => `${a || b} ${code || rs}`).trim();
  const lower = cleanText.toLowerCase();

  // 1. Detect Type (Expense vs Income)
  let type = 'Expense';
  let isCredit = false;
  let isDebit = false;

  for (const kw of CREDIT_KEYWORDS) {
    if (lower.includes(kw)) {
      isCredit = true;
      break;
    }
  }

  for (const kw of DEBIT_KEYWORDS) {
    if (lower.includes(kw)) {
      isDebit = true;
      break;
    }
  }

  // Handle "credited to merchant" vs "debited from your A/C"
  if (isMoneyIn(factsOf(text))) {
    type = 'Income';
  } else if (lower.includes('debited') || lower.includes('purchase') || lower.includes('spent') || lower.includes('withdrawn')) {
    type = 'Expense';
  } else if (isCredit && !isDebit) {
    type = 'Income';
  } else {
    type = 'Expense';
  }

  // 2. Extract Amount & Currency
  // Strip out "Avl Bal LKR 12,345.00" or "Available Balance Rs. 50,000" before matching transaction amount
  const textWithoutAvailBal = cleanText.replace(
    /(?:avail(?:able)?|avl|curr(?:ent)?|new|rem(?:aining)?)\s*(?:bal(?:ance)?|limit)\s*[:=-]?\s*(?:LKR|Rs\.?|SLR|USD|\$|EUR|GBP)?\s*[\d,]+(?:\.\d{1,2})?/gi,
    ''
  );

  let amount = 0;
  let currency = '';

  const prefixMatch = textWithoutAvailBal.match(CURRENCY_PREFIX_REGEX) || cleanText.match(CURRENCY_PREFIX_REGEX);
  const suffixMatch = !prefixMatch ? (textWithoutAvailBal.match(CURRENCY_SUFFIX_REGEX) || cleanText.match(CURRENCY_SUFFIX_REGEX)) : null;

  if (prefixMatch) {
    amount = parseFloat(prefixMatch[2].replace(/,/g, '')) || 0;
    currency = prefixMatch[1];
  } else if (suffixMatch) {
    amount = parseFloat(suffixMatch[1].replace(/,/g, '')) || 0;
    currency = suffixMatch[2];
  } else {
    const numMatch = textWithoutAvailBal.match(AMOUNT_FALLBACK_REGEX);
    if (numMatch) {
      amount = parseFloat(numMatch[1].replace(/,/g, '')) || 0;
    } else {
      const kMatch = textWithoutAvailBal.match(/\b(\d+(?:\.\d+)?)\s*k\b/i);
      if (kMatch) {
        amount = parseFloat(kMatch[1]) * 1000;
      } else {
        const allNums = [...textWithoutAvailBal.matchAll(/\b(\d{1,3}(?:,\d{3})+|\d+(?:\.\d{1,2})?)\b/g)]
          .map(m => parseFloat(m[1].replace(/,/g, '')))
          .filter(n => n > 0 && !(n >= 2020 && n <= 2035 && Number.isInteger(n)));
        if (allNums.length > 0) {
          amount = allNums[0];
        }
      }
    }
  }

  // Every amount that names a currency: a card alert may also give the bank's own local figure.
  const amounts = [...textWithoutAvailBal.matchAll(new RegExp(CURRENCY_PREFIX_REGEX.source, 'gi'))]
    .map((m) => ({ amount: parseFloat(m[2].replace(/,/g, '')) || 0, currency: currencyCode(m[1]) }));

  if (!amount || amount <= 0) {
    return { success: false, error: 'Could not find an amount. Example: "LKR 4,500 debited at Keells Super"' };
  }

  // 3. Extract Merchant / Payee / Note
  let merchant = '';

  const atMatch = cleanText.match(/\bat\s+([A-Za-z0-9\s&'._/-]{2,42}?)(?:\s+(?:on|ref|txn|via|dt|dated|with|avail|avl|bal|available|for|card|a\/c|\.|,|\d{1,2}[:/-]))/i)
    || cleanText.match(/\bat\s+([A-Za-z0-9\s&'._-]{2,36})$/i);
  const toMatch = cleanText.match(/\b(?:to|towards)\s+([A-Za-z0-9\s&'._-]{2,40}?)(?:\s+(?:on|ref|txn|via|dt|with|avail|avl|bal|available|\.|,|\d{1,2}[:/-]))/i);
  const fromMatch = type === 'Income'
    ? cleanText.match(/\bfrom\s+([A-Za-z0-9\s&'._-]{2,40}?)(?:\s+(?:on|ref|txn|via|dt|to|into|avail|avl|bal|\.|,|$))/i)
    : null;
  const remMatch = cleanText.match(/(?:remarks|info|narration|desc|details|merchant|location)\s*[:-]\s*([A-Za-z0-9\s&'._-]{2,38})/i);
  const nlMatch = cleanText.match(/\b(?:on|for)\s+([A-Za-z0-9\s&'-]{2,45}?)(?:\s+(?:today|yesterday|from|into|via|using|with)\b|$)/i);

  if (remMatch && remMatch[1]) {
    merchant = cleanMerchant(remMatch[1]);
  } else if (atMatch && atMatch[1]) {
    merchant = cleanMerchant(atMatch[1]);
  } else if (fromMatch && fromMatch[1]) {
    merchant = cleanMerchant(fromMatch[1]);
  } else if (toMatch && toMatch[1]) {
    merchant = cleanMerchant(toMatch[1]);
  } else if (nlMatch && nlMatch[1]) {
    merchant = cleanMerchant(nlMatch[1]);
  }

  if (!merchant) {
    if (lower.includes('keells')) merchant = 'Keells Super';
    else if (lower.includes('cargills')) merchant = 'Cargills Food City';
    else if (lower.includes('glomark')) merchant = 'Glomark Supermarket';
    else if (lower.includes('arpico')) merchant = 'Arpico Supercentre';
    else if (lower.includes('spar')) merchant = 'SPAR Supermarket';
    else if (lower.includes('uber eats')) merchant = 'Uber Eats';
    else if (lower.includes('uber')) merchant = 'Uber';
    else if (lower.includes('pickme food')) merchant = 'PickMe Food';
    else if (lower.includes('pickme')) merchant = 'PickMe';
    else if (lower.includes('ceypetco') || lower.includes('fuel') || lower.includes('lioc')) merchant = 'Fuel Station';
    else if (lower.includes('sinopec')) merchant = 'Sinopec Fuel';
    else if (lower.includes('dialog')) merchant = 'Dialog Bill';
    else if (lower.includes('mobitel') || lower.includes('slt')) merchant = 'SLT-Mobitel Bill';
    else if (lower.includes('airtel') || lower.includes('hutch')) merchant = 'Mobile Reload / Bill';
    else if (lower.includes('ceb') || lower.includes('leco') || lower.includes('electricity')) merchant = 'Electricity Bill';
    else if (lower.includes('water board') || lower.includes('nwsdb')) merchant = 'Water Board Bill';
    else if (lower.includes('netflix')) merchant = 'Netflix Subscription';
    else if (lower.includes('spotify')) merchant = 'Spotify';
    else if (lower.includes('daraz')) merchant = 'Daraz Shopping';
    else if (lower.includes('salary') || lower.includes('payroll')) merchant = 'Monthly Salary';
    else if (lower.includes('atm')) merchant = 'ATM Cash Withdrawal';
    else {
      const stripped = cleanText
        .replace(CURRENCY_PREFIX_REGEX, '')
        .replace(CURRENCY_SUFFIX_REGEX, '')
        .replace(/\b(\d+(?:\.\d+)?\s*k|\d[\d,.]*)\b/gi, '')
        .replace(/\b(spent|paid|received|got|earned|bought|debited|credited|for|on|at|today|yesterday|rs|lkr|usd|your|account|card|ac|ending|txn|alert)\b/gi, '')
        .replace(/[.,;:*#/-]+/g, ' ')
        .replace(/\s+/g, ' ')
        .trim();
      if (stripped.length >= 2 && stripped.length <= 45) {
        merchant = cleanMerchant(stripped);
      }
    }
  }

  // 4. Detect Bank Name & Account/Card 4-digit hint
  let accountHint = '';
  const acctMatch = cleanText.match(/(?:a\/c|account|card|acct|ending|no\.?)\s*(?:no\.?|ending|in|\*+|x+|xx|#|\.)*\s*[*xX.#-]*(\d{3,4})\b/i)
    || cleanText.match(/[*xX]{2,}(\d{4})\b/);
  if (acctMatch) {
    accountHint = acctMatch[1];
  }

  let detectedBank = '';
  let matchedAccountId = '';
  for (const bank of BANK_ALIASES) {
    if (bank.keywords.some(k => lower.includes(k))) {
      detectedBank = bank.label;
      if (accounts && accounts.length > 0) {
        const foundByBank = accounts.find(a =>
          a.name && bank.matchTokens.some(tok => a.name.toLowerCase().includes(tok))
        );
        if (foundByBank) matchedAccountId = foundByBank.id;
      }
      break;
    }
  }

  if (accounts && accounts.length > 0) {
    if (accountHint) {
      const foundByDigits = accounts.find(a =>
        (a.account_number && String(a.account_number).endsWith(accountHint)) ||
        (a.name && a.name.includes(accountHint))
      );
      if (foundByDigits) matchedAccountId = foundByDigits.id;
    }
    if (!matchedAccountId) {
      const byName = accounts.find(a => a.name && lower.includes(a.name.toLowerCase()));
      if (byName) matchedAccountId = byName.id;
    }
  }

  // 5. Extract Date (supports DD/MM/YYYY, DD-MMM-YYYY, YYYY-MM-DD, "yesterday")
  let date = todayYMD();
  if (lower.includes('yesterday')) {
    const yest = new Date();
    yest.setDate(yest.getDate() - 1);
    date = toYMD(yest);
  } else {
    const isoMatch = cleanText.match(/\b(20\d{2})[-/](0[1-9]|1[0-2])[-/](0[1-9]|[12]\d|3[01])\b/);
    const dmyMatch = cleanText.match(/\b(\d{1,2})[-/]([A-Za-z]{3}|\d{1,2})[-/](\d{2,4})\b/);
    if (isoMatch) {
      date = `${isoMatch[1]}-${isoMatch[2]}-${isoMatch[3]}`;
    } else if (dmyMatch) {
      try {
        const day = parseInt(dmyMatch[1], 10);
        const month = dmyMatch[2];
        let year = parseInt(dmyMatch[3], 10);
        if (year < 100) year += 2000;

        const MONTH_NAMES = {
          jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6,
          jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12
        };

        let mNum = parseInt(month, 10);
        if (isNaN(mNum)) {
          mNum = MONTH_NAMES[month.toLowerCase().slice(0, 3)] || (new Date().getMonth() + 1);
        }

        if (day >= 1 && day <= 31 && mNum >= 1 && mNum <= 12 && year >= 2000 && year <= 2100) {
          date = `${year}-${String(mNum).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
        }
      } catch {}
    }
  }

  return {
    success: true,
    amount: parseFloat(amount.toFixed(2)),
    type,
    merchant: merchant || (type === 'Income' ? 'Bank Credit' : 'Card / Bank Payment'),
    date,
    accountHint,
    detectedBank,
    matchedAccountId,
    currency: currencyCode(currency),
    currencyWritten: currency !== '',
    amounts,
    raw: cleanText
  };
}

export const SAMPLE_BANK_SMS = [
  'ComBank Alert: Your Card ending 4821 was debited for LKR 4,850.00 at KEELLS SUPER on 16/10/2026. Avl Bal LKR 84,200.00',
  'Sampath Vishwa: A/C *9012 credited with LKR 185,000.00 on 15-Oct-2026. Remarks: Monthly Salary',
  'HNB SMS Alert: Purchase of Rs. 2,340.00 using Card xx3310 at UBER EATS. Available Balance Rs. 42,110.00',
];
