declare module "nodemailer" {
  export type SendMailOptions = {
    from?: string;
    to?: string;
    replyTo?: string;
    subject?: string;
    text?: string;
  };

  export type TransportOptions = {
    host: string;
    port: number;
    secure?: boolean;
    requireTLS?: boolean;
    connectionTimeout?: number;
    greetingTimeout?: number;
    socketTimeout?: number;
    auth?: { user: string; pass: string };
  };

  export type Transporter = {
    sendMail: (mail: SendMailOptions) => Promise<unknown>;
  };

  export function createTransport(options: TransportOptions): Transporter;

  const nodemailer: { createTransport: typeof createTransport };
  export default nodemailer;
}
