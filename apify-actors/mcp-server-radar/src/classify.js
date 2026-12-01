// Deterministic category labels from a server's name, title, and description.
// Rules only — no model calls. A server can have more than one category.

export const CATEGORIES = [
    'Search/Web',
    'Git/DevTools',
    'Browser/Automation',
    'Database/Data',
    'Communication',
    'Cloud/Infra',
    'Payments/Commerce',
    'Files/Storage',
    'AI/LLM',
    'Productivity',
    'Security',
    'Official/Reference',
];

// Each rule is [category, RegExp]. First-pass, all matching categories are kept.
const RULES = [
    ['Search/Web', /\b(search|serp|google|bing|brave|web crawl|web search|scrape|browserless|wikipedia|news api)\b/i],
    ['Git/DevTools', /\b(github|gitlab|bitbucket|git\b|pull request|ci\/cd|devtools|source control|jira|linear\.app|sentry)\b/i],
    ['Browser/Automation', /\b(playwright|puppeteer|selenium|browser automation|headless chrome|webdriver|computer use)\b/i],
    ['Database/Data', /\b(postgres|postgresql|mysql|mongodb|sqlite|redis|elasticsearch|snowflake|bigquery|sql\b|database|supabase|prisma|clickhouse|duckdb)\b/i],
    ['Communication', /\b(slack|discord|email|gmail|outlook|twilio|sms\b|whatsapp|telegram|teams\b|zoom\b|calendar|imap|smtp)\b/i],
    ['Cloud/Infra', /\b(aws\b|azure|gcp|google cloud|kubernetes|docker|terraform|cloudflare|vercel|netlify|heroku|digitalocean|infra|devops|serverless)\b/i],
    ['Payments/Commerce', /\b(stripe|paypal|shopify|woocommerce|payments?|checkout|e-?commerce|billing|invoice|storefront)\b/i],
    ['Files/Storage', /\b(filesystem|file system|s3\b|gcs\b|dropbox|google drive|onedrive|box\.com|storage|sftp|ftp\b|blob)\b/i],
    ['AI/LLM', /\b(llm|openai|anthropic|claude|huggingface|hugging face|embedding|vector|rag\b|langchain|ollama|model context|inference|prompt)\b/i],
    ['Productivity', /\b(notion|obsidian|todoist|asana|trello|airtable|spreadsheet|docs\b|notes\b|wiki\b|knowledge base|crm\b)\b/i],
    ['Security', /\b(security|auth0|oauth|sso\b|vulnerability|cve\b|secrets? manager|vault|siem|firewall|iam\b|rbac)\b/i],
    ['Official/Reference', /\b(reference implementation|official (mcp )?server|modelcontextprotocol)\b/i],
];

export function classifyCategories({ name = '', title = '', description = '', repositoryUrl = '' } = {}) {
    const blob = `${name} ${title} ${description} ${repositoryUrl}`;
    const hits = [];
    for (const [cat, re] of RULES) {
        if (re.test(blob) && !hits.includes(cat)) hits.push(cat);
    }
    return hits;
}

export function publisherOf(name = '') {
    const n = String(name || '').trim();
    if (!n) return '';
    const i = n.indexOf('/');
    return i > 0 ? n.slice(0, i) : n;
}
