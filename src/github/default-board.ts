// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

import type { BoardSpec } from "../types/index.js";

/** The board for a repo without its own `.github/project.json`. */
export const DEFAULT_BOARD: BoardSpec = {
  title: "Engineering",
  description: "The work queue.",
  readme:
    "This board is the queue. Pick a card in 🚦 Ready, claim it, and leave hand-off notes as issue comments (Done, State, Next, Blockers).",
  template: false,
  fields: [
    {
      name: "Status",
      type: "SINGLE_SELECT",
      options: [
        { name: "📋 Backlog", color: "GRAY", description: "Not yet prioritized" },
        { name: "🚦 Ready", color: "BLUE", description: "Ready to be claimed" },
        { name: "🚧 In Progress", color: "YELLOW", description: "Claimed and being worked on" },
        {
          name: "👀 In Review",
          color: "PURPLE",
          description: "Pull request is waiting for review",
        },
        { name: "🚫 Blocked", color: "RED", description: "Waiting on something else" },
        { name: "✅ Done", color: "GREEN", description: "Merged or completed" },
      ],
    },
    {
      name: "Agent",
      type: "SINGLE_SELECT",
      options: [
        { name: "🤖 agent:claude", color: "ORANGE", description: "Claude Code" },
        { name: "🤖 agent:agy", color: "BLUE", description: "Antigravity" },
        { name: "🤖 agent:grok-build", color: "GRAY", description: "xAI grok CLI" },
        {
          name: "🤖 agent:grok-bot",
          color: "GRAY",
          description: "Grok Bot desktop app, for review and desktop checks",
        },
        {
          name: "🤖 agent:local-llm",
          color: "GRAY",
          description: "Local model through /astra, for low-risk reading",
        },
      ],
    },
    {
      name: "Role",
      type: "SINGLE_SELECT",
      options: [
        {
          name: "🏹 role:chari",
          color: "GRAY",
          description: "Scout: read-only search and log sifting",
        },
        {
          name: "🔨 role:shilpi",
          color: "YELLOW",
          description: "Artisan: builds and writes tests",
        },
        { name: "🔍 role:parikshak", color: "PURPLE", description: "Examiner: read-only review" },
        {
          name: "🧭 role:sutradhar",
          color: "BLUE",
          description: "Architect: planning and system design",
        },
      ],
    },
    {
      name: "Priority",
      type: "SINGLE_SELECT",
      options: [
        { name: "🚨 Critical", color: "RED", description: "" },
        { name: "🔥 High", color: "ORANGE", description: "" },
        { name: "🟠 Medium", color: "YELLOW", description: "" },
        { name: "🟢 Low", color: "GREEN", description: "" },
      ],
    },
    {
      name: "Runtime",
      type: "SINGLE_SELECT",
      options: [
        { name: "node", color: "GREEN", description: "" },
        { name: "python", color: "BLUE", description: "" },
        { name: "rust", color: "ORANGE", description: "" },
        { name: "c-cpp", color: "PURPLE", description: "" },
        { name: "any", color: "GRAY", description: "" },
      ],
    },
    {
      name: "Size",
      type: "SINGLE_SELECT",
      options: [
        { name: "XS", color: "GRAY", description: "" },
        { name: "S", color: "GREEN", description: "" },
        { name: "M", color: "BLUE", description: "" },
        { name: "L", color: "YELLOW", description: "" },
        { name: "XL", color: "RED", description: "" },
      ],
    },
    { name: "Iteration", type: "ITERATION", durationDays: 14 },
  ],
  views: [
    { name: "🗺️ Board", layout: "BOARD_LAYOUT" },
    { name: "🚦 Ready queue", layout: "TABLE_LAYOUT", filter: 'status:"🚦 Ready"' },
    { name: "👀 Review queue", layout: "TABLE_LAYOUT", filter: 'status:"👀 In Review"' },
  ],
};
