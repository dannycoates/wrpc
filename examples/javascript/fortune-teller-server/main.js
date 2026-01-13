/**
 * Fortune Teller Server - A mystical oracle service over wRPC/NATS
 */

import { connect } from 'nats';
import { Client } from '@wrpc/nats';
import { ok, err } from '@wrpc/core';
import { serveInterface } from './bindings/exports/wrpcExamples/fortune_teller/oracle/bindings.js';

// Fortune messages by mood
const FORTUNES = {
  'very-positive': [
    'The stars align in your favor! Great success awaits.',
    'A windfall of good fortune is heading your way!',
    'Your dreams are about to become reality.',
    'The universe says YES with enthusiasm!',
  ],
  'positive': [
    'Signs point to yes.',
    'Good things come to those who wait.',
    'Your patience will be rewarded.',
    'The outlook is favorable.',
  ],
  'neutral': [
    'The mists are unclear. Ask again later.',
    'The answer lies within yourself.',
    'Perhaps. The future is not yet written.',
    'The spirits are contemplating your query.',
  ],
  'negative': [
    'Proceed with caution.',
    'This may not be the right time.',
    'Consider an alternative path.',
    'The stars suggest patience.',
  ],
  'very-negative': [
    'The cosmic forces advise against this.',
    'The omens are not favorable.',
    'Perhaps reconsider your question.',
    'The universe gently suggests: no.',
  ],
};

// Advice strings
const ADVICE = [
  'Trust your instincts.',
  'Seek wisdom from those who have walked this path before.',
  'Remember that every ending is a new beginning.',
  'The journey matters more than the destination.',
  'Fortune favors the bold, but wisdom favors the prepared.',
  null, // Sometimes no advice
  null,
];

// Horoscope predictions by sign
const PREDICTIONS = {
  aries: 'Your fiery spirit will ignite new opportunities today.',
  taurus: 'Stability and comfort await those who remain grounded.',
  gemini: 'Communication opens doors you never knew existed.',
  cancer: 'Trust your intuition; it knows the way forward.',
  leo: 'Your natural leadership will shine brightly today.',
  virgo: 'Attention to detail brings unexpected rewards.',
  libra: 'Balance in all things leads to harmony.',
  scorpio: 'Deep insights reveal hidden truths.',
  sagittarius: 'Adventure calls - answer with courage.',
  capricorn: 'Your discipline paves the road to success.',
  aquarius: 'Innovation and originality set you apart.',
  pisces: 'Dreams hold the keys to your destiny.',
};

// Lucky colors by sign
const COLORS = {
  aries: 'red',
  taurus: 'green',
  gemini: 'yellow',
  cancer: 'silver',
  leo: 'gold',
  virgo: 'navy blue',
  libra: 'pink',
  scorpio: 'black',
  sagittarius: 'purple',
  capricorn: 'brown',
  aquarius: 'turquoise',
  pisces: 'sea green',
};

// Compatibility descriptions
const COMPATIBILITY_DESCRIPTIONS = {
  high: [
    'A match made in the heavens!',
    'The stars dance in harmony for you two.',
    'Cosmic soulmates detected.',
  ],
  medium: [
    'A promising connection with room to grow.',
    'With effort, this bond can flourish.',
    'The universe sees potential here.',
  ],
  low: [
    'Challenging, but growth comes from challenges.',
    'Different energies that require understanding.',
    'The stars suggest patience and compromise.',
  ],
};

// Get the signs in elemental groups for compatibility
const ELEMENTS = {
  fire: ['aries', 'leo', 'sagittarius'],
  earth: ['taurus', 'virgo', 'capricorn'],
  air: ['gemini', 'libra', 'aquarius'],
  water: ['cancer', 'scorpio', 'pisces'],
};

function getElement(sign) {
  for (const [element, signs] of Object.entries(ELEMENTS)) {
    if (signs.includes(sign)) return element;
  }
  return 'unknown';
}

function randomFrom(arr) {
  return arr[Math.floor(Math.random() * arr.length)];
}

function generateLuckyNumbers(count) {
  const numbers = new Set();
  while (numbers.size < count) {
    numbers.add(Math.floor(Math.random() * 99) + 1);
  }
  return Array.from(numbers).sort((a, b) => a - b);
}

function calculateCompatibility(sign1, sign2) {
  const e1 = getElement(sign1);
  const e2 = getElement(sign2);

  // Same sign = 85%
  if (sign1 === sign2) return 85;

  // Same element = 75-90%
  if (e1 === e2) return 75 + Math.floor(Math.random() * 16);

  // Complementary elements
  const complements = {
    fire: 'air',
    air: 'fire',
    earth: 'water',
    water: 'earth',
  };

  if (complements[e1] === e2) return 60 + Math.floor(Math.random() * 21);

  // Other combinations = 30-55%
  return 30 + Math.floor(Math.random() * 26);
}

// The Oracle handler implementation
const oracleHandler = {
  /**
   * Ask the oracle a question
   */
  async ask(question) {
    console.log(`Oracle received question: "${question.text}" from ${question.askerName || 'anonymous'}`);

    // Validate question length
    if (question.text.length < 3) {
      return err('question-too-short');
    }
    if (question.text.length > 500) {
      return err('question-too-long');
    }

    // Small chance of oracle confusion (for fun)
    if (Math.random() < 0.05) {
      return err('oracle-confused');
    }

    // Determine mood based on various mystical factors
    const moods = ['very-positive', 'positive', 'neutral', 'negative', 'very-negative'];
    let moodIndex;

    // If asker provided their sign, use it to influence the fortune
    if (question.askerSign) {
      const hour = new Date().getHours();
      const signIndex = ['aries', 'taurus', 'gemini', 'cancer', 'leo', 'virgo',
                        'libra', 'scorpio', 'sagittarius', 'capricorn', 'aquarius', 'pisces']
                        .indexOf(question.askerSign);
      moodIndex = (signIndex + hour) % 5;
    } else {
      moodIndex = Math.floor(Math.random() * 5);
    }

    const mood = moods[moodIndex];
    const message = randomFrom(FORTUNES[mood]);
    const luckyNumbers = generateLuckyNumbers(3);
    const advice = randomFrom(ADVICE);

    return ok({
      message,
      mood,
      luckyNumbers,
      advice,
    });
  },

  /**
   * Get daily horoscope for a sign
   */
  async getHoroscope(sign) {
    console.log(`Generating horoscope for ${sign}`);

    const today = new Date().toISOString().split('T')[0];
    const prediction = PREDICTIONS[sign];
    const luckyColor = COLORS[sign];

    // Find compatible sign (same or complementary element)
    const element = getElement(sign);
    const compatibleSigns = ELEMENTS[element].filter(s => s !== sign);
    const complementElements = { fire: 'air', air: 'fire', earth: 'water', water: 'earth' };
    compatibleSigns.push(...ELEMENTS[complementElements[element]]);
    const compatibility = randomFrom(compatibleSigns);

    // Rating 1-10 based on "cosmic energy"
    const rating = Math.floor(Math.random() * 5) + 5; // 5-10 range

    return {
      sign,
      date: today,
      prediction,
      compatibility,
      luckyColor,
      rating,
    };
  },

  /**
   * Get lucky numbers
   */
  async getLuckyNumbers(count) {
    console.log(`Generating ${count} lucky numbers`);
    const actualCount = Math.min(Math.max(count, 1), 20); // Limit to 1-20
    return generateLuckyNumbers(actualCount);
  },

  /**
   * Check compatibility between two signs
   */
  async checkCompatibility(sign1, sign2) {
    console.log(`Checking compatibility: ${sign1} + ${sign2}`);

    const percentage = calculateCompatibility(sign1, sign2);

    let descCategory;
    if (percentage >= 70) descCategory = 'high';
    else if (percentage >= 45) descCategory = 'medium';
    else descCategory = 'low';

    const description = randomFrom(COMPATIBILITY_DESCRIPTIONS[descCategory]);

    return [percentage, description];
  },

  /**
   * Answer multiple questions at once
   */
  async askMany(questions) {
    console.log(`Oracle received ${questions.length} questions`);

    // Small chance of stars being misaligned for batch requests
    if (questions.length > 10 && Math.random() < 0.1) {
      return questions.map(() => err('stars-misaligned'));
    }

    const results = [];
    for (const q of questions) {
      const result = await this.ask(q);
      results.push(result);
    }
    return results;
  },
};

async function main() {
  const natsUrl = process.env.NATS_URL || 'nats://localhost:4222';
  console.log(`Connecting to NATS at ${natsUrl}...`);

  const nc = await connect({ servers: natsUrl });
  console.log('Connected to NATS');

  const client = new Client(nc);

  // Register the oracle service
  const stop = await serveInterface(client, oracleHandler);
  console.log('Fortune Teller Oracle is ready to receive your questions!');
  console.log('Listening on: wrpc-examples:fortune-teller/oracle');

  // Handle shutdown gracefully
  process.on('SIGINT', async () => {
    console.log('\nThe Oracle is closing for the day...');
    await stop();
    await nc.drain();
    process.exit(0);
  });

  // Keep alive
  await new Promise(() => {});
}

main().catch(err => {
  console.error('Oracle encountered an error:', err);
  process.exit(1);
});
