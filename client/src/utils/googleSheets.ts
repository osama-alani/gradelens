import type { GroupSheet } from '../types';

declare global {
  interface Window {
    google?: {
      accounts?: {
        oauth2?: {
          initTokenClient: (config: {
            client_id: string;
            scope: string;
            callback: (response: { access_token?: string; error?: string }) => void;
          }) => { requestAccessToken: () => void };
        };
      };
    };
  }
}

function hexToRgbFraction(hex: string): { red: number; green: number; blue: number } {
  const cleaned = hex.replace('#', '').trim();
  const r = parseInt(cleaned.slice(0, 2), 16) / 255;
  const g = parseInt(cleaned.slice(2, 4), 16) / 255;
  const b = parseInt(cleaned.slice(4, 6), 16) / 255;
  return { red: r, green: g, blue: b };
}

/**
 * Triggers a Google Identity Services popup to get a short-lived Sheets OAuth token.
 */
export function requestGoogleAccessToken(clientId: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const oauth2 = window.google?.accounts?.oauth2;
    if (!oauth2) {
      reject(new Error('Google Identity Services script is not loaded yet. Please retry or paste a token.'));
      return;
    }
    const client = oauth2.initTokenClient({
      client_id: clientId.trim(),
      scope: 'https://www.googleapis.com/auth/spreadsheets',
      callback: (resp) => {
        if (resp.error || !resp.access_token) {
          reject(new Error(resp.error || 'Google authorization was cancelled.'));
          return;
        }
        resolve(resp.access_token);
      },
    });
    client.requestAccessToken();
  });
}

/**
 * Creates a formatted multi-tab Google Spreadsheet directly via Google Sheets API v4.
 */
export async function exportToGoogleSheets(
  accessToken: string,
  title: string,
  groups: GroupSheet[],
  includeColors: boolean,
): Promise<{ spreadsheetId: string; spreadsheetUrl: string }> {
  const usedTitles = new Set<string>();
  const sheetTitles = groups.map((g, index) => {
    let base = (g.name.trim() || `Group ${index + 1}`).slice(0, 99);
    if (usedTitles.has(base)) {
      base = `${base.slice(0, 92)} (${index + 1})`;
    }
    usedTitles.add(base);
    return base;
  });

  const createRes = await fetch('https://sheets.googleapis.com/v4/spreadsheets', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      properties: { title: title || 'GradeLens Export' },
      sheets: groups.map((_, index) => ({
        properties: {
          sheetId: index,
          title: sheetTitles[index],
          gridProperties: { frozenRowCount: 1 },
        },
      })),
    }),
  });

  if (!createRes.ok) {
    const errText = await createRes.text().catch(() => '');
    throw new Error(`Failed to create Google Sheet (${createRes.status}): ${errText.slice(0, 220)}`);
  }

  const created = (await createRes.json()) as {
    spreadsheetId: string;
    spreadsheetUrl: string;
  };

  const valueData = groups.map((g, index) => ({
    range: `'${sheetTitles[index].replace(/'/g, "''")}'!A1`,
    values: [
      ['Student Name', 'Grade'],
      ...g.students.map((s) => [s.name, s.grade === null ? '' : s.grade]),
    ],
  }));

  const writeRes = await fetch(
    `https://sheets.googleapis.com/v4/spreadsheets/${created.spreadsheetId}/values:batchUpdate`,
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        valueInputOption: 'USER_ENTERED',
        data: valueData,
      }),
    },
  );

  if (!writeRes.ok) {
    const errText = await writeRes.text().catch(() => '');
    throw new Error(`Failed to write sheet values (${writeRes.status}): ${errText.slice(0, 220)}`);
  }

  const formatRequests: Array<Record<string, unknown>> = [];

  groups.forEach((g, sheetId) => {
    // Header style
    formatRequests.push({
      repeatCell: {
        range: { sheetId, startRowIndex: 0, endRowIndex: 1, startColumnIndex: 0, endColumnIndex: 2 },
        cell: {
          userEnteredFormat: {
            backgroundColor: { red: 0.851, green: 0.882, blue: 0.949 },
            textFormat: { bold: true, foregroundColor: { red: 0.122, green: 0.306, blue: 0.471 } },
          },
        },
        fields: 'userEnteredFormat(backgroundColor,textFormat)',
      },
    });

    // Center Grade column
    formatRequests.push({
      repeatCell: {
        range: {
          sheetId,
          startRowIndex: 0,
          endRowIndex: g.students.length + 1,
          startColumnIndex: 1,
          endColumnIndex: 2,
        },
        cell: { userEnteredFormat: { horizontalAlignment: 'CENTER' } },
        fields: 'userEnteredFormat.horizontalAlignment',
      },
    });

    // Optional batch highlight colors
    if (includeColors) {
      g.students.forEach((s, idx) => {
        if (!s.batchColor) return;
        formatRequests.push({
          repeatCell: {
            range: {
              sheetId,
              startRowIndex: idx + 1,
              endRowIndex: idx + 2,
              startColumnIndex: 0,
              endColumnIndex: 2,
            },
            cell: {
              userEnteredFormat: { backgroundColor: hexToRgbFraction(s.batchColor) },
            },
            fields: 'userEnteredFormat.backgroundColor',
          },
        });
      });
    }

    // Auto-resize columns
    formatRequests.push({
      autoResizeDimensions: {
        dimensions: { sheetId, dimension: 'COLUMNS', startIndex: 0, endIndex: 2 },
      },
    });
  });

  if (formatRequests.length > 0) {
    await fetch(
      `https://sheets.googleapis.com/v4/spreadsheets/${created.spreadsheetId}:batchUpdate`,
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${accessToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ requests: formatRequests }),
      },
    );
  }

  return created;
}
