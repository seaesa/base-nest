import { Body, Button, Container, Head, Html, Preview, Text } from '@react-email/components';
import { render, toPlainText } from '@react-email/render';

import type { Locale } from '@/common/http/locale';
import type { EmailJob } from '@/infra/queue/queues';

/** Copy of an email whose point is one button. Modules write the copy; the layout and escaping live here. */
export interface ActionEmailCopy {
  subject: string;
  greeting: string;
  intro: string;
  action: string;
  footer: string;
}

interface ActionEmailProps extends ActionEmailCopy {
  locale: Locale;
  href: string;
}

// Email clients ignore stylesheets, so the look is inline.
const page = { margin: 0, padding: '24px', backgroundColor: '#f4f4f5', color: '#18181b' };
const card = { maxWidth: '480px', padding: '32px', backgroundColor: '#ffffff', borderRadius: '8px' };
const text = { fontSize: '15px', lineHeight: '24px', margin: '0 0 16px' };
const button = {
  display: 'inline-block',
  padding: '12px 20px',
  backgroundColor: '#18181b',
  color: '#ffffff',
  borderRadius: '6px',
  fontWeight: 600,
};
const muted = { fontSize: '13px', lineHeight: '20px', color: '#71717a', margin: '24px 0 0' };

function ActionEmail({ locale, subject, greeting, intro, action, href, footer }: ActionEmailProps) {
  return (
    <Html lang={locale}>
      <Head>
        <title>{subject}</title>
      </Head>
      <Preview>{intro}</Preview>
      <Body style={page}>
        <Container style={card}>
          <Text style={text}>{greeting}</Text>
          <Text style={text}>{intro}</Text>
          <Button href={href} style={button}>
            {action}
          </Button>
          <Text style={muted}>{footer}</Text>
        </Container>
      </Body>
    </Html>
  );
}

export async function actionEmail(to: string, props: ActionEmailProps): Promise<EmailJob> {
  const html = await render(<ActionEmail {...props} />);
  return { to, subject: props.subject, html, text: toPlainText(html) };
}
