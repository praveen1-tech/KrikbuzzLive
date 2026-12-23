const mongoose = require('mongoose');
const env = require('../config/env');
const connectToDB = require('../config/db');
const User = require('../models/user.model');
const { hashPassword } = require('../utils/auth');

async function seedAdmin() {
  const email = (process.env.ADMIN_EMAIL || process.argv[2] || '').trim().toLowerCase();
  const password = process.env.ADMIN_PASSWORD || process.argv[3] || '';
  const name = (process.env.ADMIN_NAME || process.argv[4] || 'Match Admin').trim();

  if (!email || !password || password.length < 6) {
    console.error(
      'Usage: node src/scripts/seedAdmin.js <email> <password(min 6 chars)> [name] (or set ADMIN_EMAIL & ADMIN_PASSWORD)'
    );
    process.exit(1);
  }

  await connectToDB(env.mongoUri);

  try {
    const existing = await User.findOne({ email });
    if (existing) {
      existing.role = 'admin';
      existing.password = await hashPassword(password);
      existing.name = name;
      await existing.save();
      console.log(`Updated existing user as admin: ${email}`);
    } else {
      const passwordHash = await hashPassword(password);
      await User.create({
        name,
        email,
        password: passwordHash,
        role: 'admin',
      });
      console.log(`Created admin user: ${email}`);
    }
  } finally {
    await mongoose.disconnect();
  }
}

seedAdmin().catch((err) => {
  console.error('Failed to seed admin:', err);
  process.exit(1);
});
