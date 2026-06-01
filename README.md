# 🎫 Advanced Discord Ticket Bot (Node.js 20)

A enterprise-grade, feature-rich Discord Ticket Management System designed for high-performance community support and server administration. Built using **Node.js 20** and **Discord.js v14**, this bot leverages a fast, local **Better-SQLite3** database engine to provide persistent data tracking, automated workflows, and comprehensive staff performance analytics.

---

## ✨ Key Features

* **📦 Local High-Performance Storage**: Uses `better-sqlite3` for instantaneous read/write operations—no complex database configuration or external clusters required.
* **⏳ Automated Ticket Lifecycles**: Built-in inactivity engine that automatically scans open channels, warns idle users, and closes abandoned tickets to keep your server clean.
* **📊 Staff Performance Tracking (KPIs)**: Logs total claims, closed tickets, and tracks response times to maintain high-quality support staff standards.
* **🤖 Smart Auto-Responder**: Features a configurable keyword-matching matrix to handle frequently asked questions instantly before staff even need to step in.
* **🎨 Modern UI/UX Components**: Interactive select menus, specialized modals, and intuitive button arrays make creating and managing tickets effortless for users.
* **📜 HTML Transcripts**: Saves beautifully stylized, interactive archives of completed tickets automatically uploaded to your logging channels.
* **🛡️ Security & Moderation**: Built-in blocklists/blacklists to easily restrict problematic users from creating spam tickets.

---

## 🛠️ Project Structure

The project directory `ticketbot/` is structured as follows:
```text
ticketbot/
├── config.js          # Core token credentials, channel settings, and role IDs
├── database.js        # SQLite table schemas, user data, and tracking queries
├── index.js           # Main execution thread, event handling, and bot logic
├── package.json       # Application dependencies, scripts, and runtime engines
└── README.md          # Project layout and installation guide

🚀 Getting Started & Setup
📋 Prerequisites
Node.js: Version 20.x or higher installed on your system.

Discord App: A registered bot account on the Discord Developer Portal.

1. Installation
Extract your ticketbot.zip folder or clone your repository, navigate to the folder where package.json is located, and install the required modules:

Bash
npm install
2. Configuration
Open config.js and input your server environment details:

token: Your secure Discord bot token.

guildId: The target Discord Server ID where the bot operates.

roles: Role IDs authorized to view and manage tickets (Admins, Staff, Support).

categories: Discord category channel IDs where open tickets will be dynamically generated.

3. Developer Gateway Intents
To allow the bot to read messages for auto-responses and manage ticket rooms smoothly, navigate to your Discord Developer Portal -> Bot and ensure the following Privileged Gateway Intents are toggled ON:

Presence Intent

Server Members Intent

Message Content Intent

💻 Running the Application
Launching in Development Mode
To start the bot application directly from your terminal console:

Bash
npm start
24/7 Hosting (Production Deployment)
For robust server environments or VPS deployment, manage the application process using PM2 so it automatically recovers from system crashes:

Bash
# Install PM2 globally
npm install pm2 -g

# Start the application
pm2 start index.js --name "ticket-system"

# Ensure the process boots up automatically with your server OS
pm2 save
pm2 startup
🤝 Contributing & License
Contributions, bug reports, and optimization ideas are welcome! Feel free to open an Issue or submit a Pull Request.

This project is provided as-is for server management and open-source personal development.
