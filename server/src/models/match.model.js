const mongoose = require('mongoose');

const teamSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true },
    shortName: { type: String, required: true, trim: true },
    squad: { type: [String], default: [] },
    bowlers: { type: [String], default: [] },
  },
  { _id: false }
);

const inningsStateSchema = new mongoose.Schema(
  {
    battingTeam: { type: String, default: '' },
    bowlingTeam: { type: String, default: '' },
    runs: { type: Number, default: 0, min: 0 },
    wickets: { type: Number, default: 0, min: 0, max: 10 },
    legalBalls: { type: Number, default: 0, min: 0 },
    overs: { type: String, default: '0.0' },
    runRate: { type: Number, default: 0, min: 0 },
    striker: { type: String, default: '' },
    nonStriker: { type: String, default: '' },
    bowler: { type: String, default: '' },
    nextBatterIndex: { type: Number, default: 2 },
    bowlerIndex: { type: Number, default: 0 },
  },
  { _id: false }
);

const matchSchema = new mongoose.Schema(
  {
    matchId: {
      type: String,
      required: true,
      unique: true,
      trim: true,
    },
    title: {
      type: String,
      required: true,
      trim: true,
    },
    teams: {
      teamA: { type: teamSchema, required: true },
      teamB: { type: teamSchema, required: true },
    },
    oversLimit: {
      type: Number,
      default: 5,
      min: 1,
      max: 50,
    },
    status: {
      type: String,
      enum: ['live', 'completed'],
      default: 'live',
    },
    matchCycle: {
      type: Number,
      default: 1,
      min: 1,
    },
    currentInnings: {
      type: Number,
      enum: [1, 2],
      default: 1,
    },
    lastSeq: {
      type: Number,
      default: 0,
      min: 0,
    },
    target: {
      type: Number,
      default: null,
    },
    result: {
      type: String,
      default: '',
    },
    scheduledAt: {
      type: Date,
      default: () => new Date(),
    },
    innings1: { type: inningsStateSchema, default: () => ({}) },
    innings2: { type: inningsStateSchema, default: () => ({}) },
  },
  { timestamps: true }
);

module.exports = mongoose.model('Match', matchSchema);
