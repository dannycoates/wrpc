/**
 * Fortune Teller Client - Consult the mystical Oracle via wRPC/NATS
 */

import { connect } from 'nats';
import { Client } from '@wrpc/nats';
import { isOk, isErr } from '@wrpc/core';
import {
  ask,
  getHoroscope,
  getLuckyNumbers,
  checkCompatibility,
  askMany,
} from './bindings/wrpcExamples/fortune_teller/oracle/bindings.js';

function printDivider() {
  console.log('\n' + '='.repeat(60) + '\n');
}

function formatFortune(fortune) {
  const moodEmoji = {
    'very-positive': '****',
    'positive': '***',
    'neutral': '**',
    'negative': '*',
    'very-negative': '',
  };

  console.log(`  Message: "${fortune.message}"`);
  console.log(`  Mood: ${fortune.mood} ${moodEmoji[fortune.mood] || ''}`);
  console.log(`  Lucky Numbers: ${fortune.luckyNumbers.join(', ')}`);
  if (fortune.advice) {
    console.log(`  Advice: ${fortune.advice}`);
  }
}

function formatHoroscope(horoscope) {
  console.log(`  Sign: ${horoscope.sign.toUpperCase()}`);
  console.log(`  Date: ${horoscope.date}`);
  console.log(`  Prediction: ${horoscope.prediction}`);
  console.log(`  Best Match Today: ${horoscope.compatibility}`);
  console.log(`  Lucky Color: ${horoscope.luckyColor}`);
  console.log(`  Rating: ${'*'.repeat(horoscope.rating)}/********** (${horoscope.rating}/10)`);
}

async function main() {
  const natsUrl = process.env.NATS_URL || 'nats://localhost:4222';
  console.log(`Connecting to NATS at ${natsUrl}...`);

  const nc = await connect({ servers: natsUrl });
  console.log('Connected to NATS\n');

  const client = new Client(nc);

  console.log('Welcome to the Mystical Oracle!');
  console.log('===============================');

  printDivider();

  // 1. Ask a simple question
  console.log('1. ASKING THE ORACLE A QUESTION');
  console.log('   Question: "Will I find success in my endeavors?"');

  const fortune1 = await ask(
    { text: 'Will I find success in my endeavors?', askerName: null, askerSign: null },
    client
  );

  if (isOk(fortune1)) {
    console.log('\n   The Oracle speaks:');
    formatFortune(fortune1.ok);
  } else {
    console.log(`   Oracle error: ${fortune1.err}`);
  }

  printDivider();

  // 2. Ask with personal details
  console.log('2. ASKING WITH ZODIAC SIGN (Leo)');
  console.log('   Question: "Should I take that new opportunity?"');

  const fortune2 = await ask(
    {
      text: 'Should I take that new opportunity?',
      askerName: 'Curious Seeker',
      askerSign: 'leo',
    },
    client
  );

  if (isOk(fortune2)) {
    console.log('\n   The Oracle speaks:');
    formatFortune(fortune2.ok);
  } else {
    console.log(`   Oracle error: ${fortune2.err}`);
  }

  printDivider();

  // 3. Get a horoscope
  console.log('3. DAILY HOROSCOPE FOR SCORPIO');

  const horoscope = await getHoroscope('scorpio', client);
  console.log('\n   Your horoscope:');
  formatHoroscope(horoscope);

  printDivider();

  // 4. Get lucky numbers
  console.log('4. LUCKY NUMBERS (requesting 6)');

  const luckyNumbers = await getLuckyNumbers(6, client);
  console.log(`\n   Your lucky numbers are: ${luckyNumbers.join(', ')}`);
  console.log('   (Use them wisely!)');

  printDivider();

  // 5. Check compatibility
  console.log('5. ZODIAC COMPATIBILITY CHECK');
  console.log('   Checking: Aries + Libra');

  const [percentage, description] = await checkCompatibility('aries', 'libra', client);
  console.log(`\n   Compatibility: ${percentage}%`);
  console.log(`   The Oracle says: "${description}"`);

  // Check another pair
  console.log('\n   Checking: Taurus + Virgo');
  const [percentage2, description2] = await checkCompatibility('taurus', 'virgo', client);
  console.log(`\n   Compatibility: ${percentage2}%`);
  console.log(`   The Oracle says: "${description2}"`);

  printDivider();

  // 6. Batch questions
  console.log('6. BATCH FORTUNE TELLING (3 questions at once)');

  const questions = [
    { text: 'Will I travel this year?', askerName: 'Alice', askerSign: 'gemini' },
    { text: 'Is love in the cards for me?', askerName: 'Bob', askerSign: 'pisces' },
    { text: 'Should I start that project?', askerName: null, askerSign: null },
  ];

  const batchResults = await askMany(questions, client);

  for (let i = 0; i < questions.length; i++) {
    console.log(`\n   Q${i + 1}: "${questions[i].text}" (${questions[i].askerName || 'anonymous'})`);
    const result = batchResults[i];
    if (isOk(result)) {
      formatFortune(result.ok);
    } else {
      console.log(`   Oracle error: ${result.err}`);
    }
  }

  printDivider();

  // 7. Test error handling - question too short
  console.log('7. ERROR HANDLING TEST');
  console.log('   Asking a question that\'s too short: "?"');

  const errorResult = await ask(
    { text: '?', askerName: null, askerSign: null },
    client
  );

  if (isErr(errorResult)) {
    console.log(`\n   Expected error received: "${errorResult.err}"`);
  } else {
    console.log('   Unexpected: got a fortune for an invalid question');
  }

  printDivider();

  console.log('Thank you for consulting the Mystical Oracle!');
  console.log('May the stars guide your path.\n');

  await nc.drain();
}

main().catch(err => {
  console.error('Client error:', err);
  process.exit(1);
});
