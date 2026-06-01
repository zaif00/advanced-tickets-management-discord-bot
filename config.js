module.exports = {
  token: "YOUR_DISCORD_BOT_TOKEN",
  guildId: "YOUR_DISCORD_SERVER_ID",

  // Prefix for all commands
  prefix: "!",

  // Role IDs
  roles: {
    admin: "ADMIN_ROLE_ID",
    staffSupport: "ROLE_ID",
    staffClaim: "ROLE_ID",
    staffReport: "ROLE_ID",
    staffServices: "ROLE_ID",
    moderator: "ROLE_ID",
  },

  // Category IDs
  categories: {
    support:  "CATEGORY_ID",
    claim:    "",
    report:   "",
    services: "",
    closed:   "",  
  },

  // Channel IDs
  logChannel:  "CHANNEL_ID",
  panelChannel:  "",
  feedbackChannel: "",
  transcriptChannel: "",

  branding: {
    name: "TICKET SYSTEM",
    color: "#00FF88",
    accentColor: "#FFD700",
    errorColor: "#FF4444",
    successColor: "#00FF88",
    warningColor: "#FFAA00",
    infoColor: "#00AAFF",
    thumbnailUrl: "",
    footerText: "• Premium Ticket System",
    footerIcon: "",
    bannerUrl: "",
  },

  settings: {
    maxTicketsPerUser: 2,
    autoCloseInactiveHours: 48,
    autoCloseWarnHours: 44,
    autoDeleteClosedMinutes: 5,
    requireReasonOnClose: true,
    enableFeedback: true,
    enableAutoResponder: true,
    enablePrioritySystem: true,
    enableClaimSystem: true,
    enableTagSystem: true,
    enableMoveToClosed: false,
    ticketNumberPadding: 4,
    cooldownSeconds: 30,
    maxNotesPerTicket: 20,
    pingStaffOnCreate: true,
    allowUserClose: true,
    showQueuePosition: true,
    enableAntiSpam: true,
    antiSpamThreshold: 5,
  },

  ticketTypes: {
    support: {
      label: "General Support",
      shortLabel: "Support",
      description: "Get help with anything — questions, issues, guidance",
      emoji: "💬",
      color: "#00AAFF",
      staffRoles: ["staffSupport", "moderator"],
      welcomeMessage: "Welcome! Please describe your issue in detail.\nOur team will assist you as soon as possible.",
      questions: [
        "📝 **What do you need help with?**",
        "🔗 **Any relevant links, screenshots, or context?**",
      ],
      channelPrefix: "support",
    },
    claim: {
      label: "Claim Rewards",
      shortLabel: "Claim",
      description: "Claim giveaway prizes, event rewards, or gambling earnings",
      emoji: "🎁",
      color: "#FFD700",
      staffRoles: ["staffClaim"],
      welcomeMessage: "Welcome! Please provide your claim details.\nA staff member will verify and process it shortly.",
      questions: [
        "🏆 **What are you claiming?** (Giveaway / Event / Gambling Earnings)",
        "🔢 **Provide proof** (screenshot, message link, or transaction ID)",
        "💰 **Amount or Prize?**",
      ],
      channelPrefix: "claim",
    },
    report: {
      label: "Report",
      shortLabel: "Report",
      description: "Report a staff member, user, or bug — fully confidential",
      emoji: "🚨",
      color: "#FF4444",
      staffRoles: ["staffReport", "admin"],
      welcomeMessage: "Your report is **strictly confidential**.\nPlease provide as much detail as possible.",
      questions: [
        "⚠️ **Type of report?** (Staff / User / Bug / Other)",
        "👤 **Who or what are you reporting?**",
        "📋 **Describe the incident with evidence**",
      ],
      channelPrefix: "report",
    },
    services: {
      label: "Services",
      shortLabel: "Services",
      description: "Purchase services, partnerships, paid promotions & more",
      emoji: "🛒",
      color: "#AA00FF",
      staffRoles: ["staffServices"],
      welcomeMessage: "Welcome to our services desk!\nLet us know what you're interested in.",
      questions: [
        "🛍️ **What service?** (Purchase / Partnership / Paid Promotion / Other)",
        "📝 **Describe what you need**",
        "💵 **Budget or offer?**",
      ],
      channelPrefix: "services",
    },
  },

  autoResponses: [
    {
      keywords: ["how to claim", "claim reward", "where claim", "how do i claim", "claim my prize"],
      response: "🎁 **How to Claim:**\n> 1️⃣ Open a **Claim Rewards** ticket\n> 2️⃣ Provide proof\n> 3️⃣ Staff will verify & deliver\n> ⏳ Usually takes **5-30 minutes**.",
    },
    {
      keywords: ["giveaway", "next giveaway", "how to enter giveaway"],
      response: "🎉 **Giveaway Info:**\n> • Check our giveaway channel\n> • React or click to enter\n> • Winners announced there\n> • Claim via **Claim Rewards** ticket",
    },
    {
      keywords: ["partner", "partnership", "collab"],
      response: "🤝 **Partnership:**\n> Provide your server name, invite, member count, and what you offer.\n> Staff will review your proposal.",
    },
    {
      keywords: ["promotion", "paid promo", "advertise"],
      response: "📢 **Paid Promotion:**\n> Staff will share pricing & availability shortly.",
    },
    {
      keywords: ["gambling", "gamble", "bet", "casino", "earnings", "withdraw"],
      response: "🎰 **Gambling Earnings:**\n> 1️⃣ Screenshot your balance\n> 2️⃣ Open a **Claim Rewards** ticket\n> 3️⃣ Staff will verify & process",
    },
    {
      keywords: ["not working", "broken", "bug", "glitch", "error"],
      response: "🐛 **Bug Report:**\n> Please provide:\n> • What's broken\n> • Steps to reproduce\n> • Screenshots",
    },
    {
      keywords: ["how long", "wait time", "when will", "response time"],
      response: "⏳ **Response Times:**\n> 🔵 Support: 15-30 min\n> 🟡 Claims: 5-30 min\n> 🔴 Reports: 1-2 hours\n> 🟣 Services: 30 min - 1 hour",
    },
    {
      keywords: ["scam", "scammed", "fraud", "fake"],
      response: "🚫 **Scam Report:**\n> 1️⃣ Don't delete evidence\n> 2️⃣ Screenshot everything\n> 3️⃣ Open a **Report** ticket immediately",
    },
    {
      keywords: ["thank you", "thanks", "ty", "thx", "appreciate"],
      response: "💚 **You're welcome!**\n> Happy to help! Close the ticket if your issue is resolved.",
    },
    {
      keywords: ["ban", "banned", "appeal", "unban"],
      response: "🔨 **Ban Appeal:**\n> Provide your username, ID, ban reason (if known), and why you should be unbanned.",
    },
  ],
};
