import nodemailer from "nodemailer";

export interface MailImage {
  readonly cid: string;
  readonly png: Buffer;
}

export interface MailMessage {
  readonly to: readonly string[];
  readonly subject: string;
  readonly html: string;
  readonly images: readonly MailImage[];
  readonly pdf?: { readonly filename: string; readonly content: Buffer };
}

/** Gmail SMTP with an App Password (GMAIL_USER + GMAIL_APP_PASSWORD in .env). */
export function gmailConfigured(env: NodeJS.ProcessEnv = process.env): boolean {
  return Boolean(env.GMAIL_USER && env.GMAIL_APP_PASSWORD);
}

export async function sendReport(msg: MailMessage, env: NodeJS.ProcessEnv = process.env): Promise<string> {
  if (!gmailConfigured(env)) {
    throw new Error("Email needs GMAIL_USER and GMAIL_APP_PASSWORD in .env (Google Account → Security → App passwords).");
  }
  if (msg.to.length === 0) throw new Error("No recipients: add report.to in config/family.yaml");
  const transport = nodemailer.createTransport({
    service: "gmail",
    auth: { user: env.GMAIL_USER, pass: env.GMAIL_APP_PASSWORD?.replace(/\s+/g, "") },
  });
  try {
    const info = await transport.sendMail({
      from: `kidsheets <${env.GMAIL_USER}>`,
      to: [...msg.to],
      subject: msg.subject,
      html: msg.html,
      attachments: [
        ...msg.images.map((i) => ({ filename: `${i.cid}.png`, content: i.png, cid: i.cid })),
        ...(msg.pdf ? [{ filename: msg.pdf.filename, content: msg.pdf.content, contentType: "application/pdf" }] : []),
      ],
    });
    return info.messageId;
  } catch (error) {
    const m = (error as Error).message;
    if (/Invalid login|Username and Password not accepted|EAUTH/i.test(m)) {
      throw new Error("Gmail rejected the login. Use a 16-character App Password (not your normal password) in GMAIL_APP_PASSWORD.");
    }
    throw new Error(`Sending email failed: ${m}`);
  } finally {
    transport.close();
  }
}
