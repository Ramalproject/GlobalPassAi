/** The part of nodemailer this API uses. */
declare module 'nodemailer' {
  interface Transporter { sendMail(mail: { from: string; to: string; replyTo?: string; subject: string; text: string }): Promise<{ messageId: string }> }
  export function createTransport(options: { host: string; port: number; secure: boolean; auth: { user: string; pass: string } }): Transporter;
}
