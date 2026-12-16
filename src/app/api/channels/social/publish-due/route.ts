import { NextResponse } from 'next/server';

export async function POST() {
  return NextResponse.json(
    { disabled: true, error: 'Instagram and Facebook social publishing is disabled. Only WhatsApp is active.' },
    { status: 403 },
  );
}
