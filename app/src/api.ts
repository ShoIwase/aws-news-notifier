const BASE_URL = process.env.EXPO_PUBLIC_API_URL || 'http://localhost:3000';

export type Announcement = {
  id: string;
  title: string;
  summary: string;
  link: string;
  published_at: string;
  services: string[];
};

export async function getAnnouncements(service?: string): Promise<Announcement[]> {
  const url = service
    ? `${BASE_URL}/announcements?service=${encodeURIComponent(service)}`
    : `${BASE_URL}/announcements`;
  const res = await fetch(url);
  return res.json();
}

export async function getServices(): Promise<string[]> {
  const res = await fetch(`${BASE_URL}/services`);
  return res.json();
}

export async function registerDevice(token: string, subscribedServices: string[]) {
  await fetch(`${BASE_URL}/devices`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ token, subscribedServices }),
  });
}
