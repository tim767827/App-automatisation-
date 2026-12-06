import type ExcelJS from 'exceljs';
import type { Activity, DirectoryProfile, Team } from '../types/capfinances';
import { PRIORITY_LABELS, formatDateFR } from '../lib/defaults';

export interface ExcelBuildParams {
  format: 'A' | 'B' | 'C';
  periodLabel: string;
  startDate: string;
  endDate: string;
  activities: Activity[];
  directory: DirectoryProfile[];
  teams: Team[];
}

const STATUS_FR: Record<Activity['status'], string> = {
  recorded: 'Enregistrée',
  in_review: 'En révision',
  validated: 'Validée',
};

function sanitizeSheetName(name: string, usedNames: Set<string>): string {
  let clean = name.replace(/[\\/*?:[\]]/g, '').trim().slice(0, 28) || 'Onglet';
  let candidate = clean;
  let n = 2;
  while (usedNames.has(candidate.toLowerCase())) {
    candidate = `${clean.slice(0, 24)} (${n})`;
    n++;
  }
  usedNames.add(candidate.toLowerCase());
  return candidate;
}

function teamNamesFor(teamIds: string[], teams: Team[]): string {
  if (!teamIds || teamIds.length === 0) return 'Aucune équipe';
  return teamIds
    .map((id) => teams.find((t) => t.id === id)?.name || id)
    .join(', ');
}

function styleHeaderRow(row: ExcelJS.Row) {
  row.height = 24;
  row.eachCell((cell) => {
    cell.font = { bold: true, color: { argb: 'FFFFFFFF' }, size: 11 };
    cell.fill = {
      type: 'pattern',
      pattern: 'solid',
      fgColor: { argb: 'FF0F172A' },
    };
    cell.alignment = { vertical: 'middle', horizontal: 'left' };
    cell.border = {
      bottom: { style: 'thin', color: { argb: 'FFCBD5E1' } },
    };
  });
}

function addActivitiesSheet(
  wb: ExcelJS.Workbook,
  sheetName: string,
  activities: Activity[],
  teams: Team[],
  periodLabel: string
) {
  const ws = wb.addWorksheet(sheetName, {
    views: [{ state: 'frozen', ySplit: 3 }],
  });

  ws.mergeCells('A1:I1');
  const titleCell = ws.getCell('A1');
  titleCell.value = `Capfinances — ${sheetName} (${periodLabel})`;
  titleCell.font = { bold: true, size: 13, color: { argb: 'FF0F172A' } };

  ws.getCell('A2').value = `Généré le ${new Date().toLocaleDateString('fr-FR')} · ${activities.length} activité(s)`;
  ws.getCell('A2').font = { italic: true, size: 10, color: { argb: 'FF475569' } };

  const headers = [
    'Date',
    'Collaborateur',
    'Équipe(s)',
    'Catégorie',
    'Mode',
    'Titre',
    'Description / Détails',
    'Priorité',
    'Statut',
  ];

  const headerRow = ws.addRow(headers);
  styleHeaderRow(headerRow);

  activities.forEach((act, idx) => {
    const formDetails = Object.entries(act.formData || {})
      .filter(([, v]) => v !== '' && v !== false)
      .map(([k, v]) => `${k}: ${v === true ? 'Oui' : v}`)
      .join(' | ');
    const fullDesc = [act.description, formDetails].filter(Boolean).join(' — ');

    const row = ws.addRow([
      formatDateFR(act.date),
      act.authorName,
      teamNamesFor(act.teamIds, teams),
      act.categoryName,
      act.mode === 'structured' ? 'Structurée' : 'Libre',
      act.title,
      fullDesc || '—',
      PRIORITY_LABELS[act.priority],
      `${STATUS_FR[act.status]}${act.locked ? ' (Verrouillée)' : ''}`,
    ]);

    if (idx % 2 === 1) {
      row.eachCell((cell) => {
        cell.fill = {
          type: 'pattern',
          pattern: 'solid',
          fgColor: { argb: 'FFF8FAFC' },
        };
      });
    }
    row.alignment = { vertical: 'top', wrapText: true };
  });

  const totalRow = ws.addRow([
    'TOTAL',
    '',
    '',
    '',
    '',
    `${activities.length} activité(s)`,
    '',
    '',
    `${activities.filter((a) => a.status === 'validated').length} validée(s)`,
  ]);
  totalRow.font = { bold: true, color: { argb: 'FF0F172A' } };
  totalRow.eachCell((cell) => {
    cell.fill = {
      type: 'pattern',
      pattern: 'solid',
      fgColor: { argb: 'FFE2E8F0' },
    };
  });

  ws.columns = [
    { width: 13 },
    { width: 22 },
    { width: 24 },
    { width: 16 },
    { width: 13 },
    { width: 32 },
    { width: 44 },
    { width: 13 },
    { width: 20 },
  ];

  ws.autoFilter = {
    from: { row: 3, column: 1 },
    to: { row: 3, column: 9 },
  };
}

function addStatsSheet(
  wb: ExcelJS.Workbook,
  activities: Activity[],
  directory: DirectoryProfile[],
  teams: Team[],
  periodLabel: string,
  usedNames: Set<string>
) {
  const ws = wb.addWorksheet(sanitizeSheetName('Statistiques', usedNames));

  ws.mergeCells('A1:E1');
  ws.getCell('A1').value = `Capfinances — Synthèse statistique (${periodLabel})`;
  ws.getCell('A1').font = { bold: true, size: 13, color: { argb: 'FF0F172A' } };

  ws.addRow([]);
  const kpiHeader = ws.addRow(['Indicateur', 'Valeur', 'Détail', '', '']);
  styleHeaderRow(kpiHeader);

  const total = activities.length;
  const validated = activities.filter((a) => a.status === 'validated').length;
  const urgent = activities.filter((a) => a.priority === 'urgent').length;
  const locked = activities.filter((a) => a.locked).length;

  ws.addRow(['Total des activités', total, 'Ensemble des saisies sur la période']);
  ws.addRow(['Activités validées', validated, `${total > 0 ? Math.round((validated / total) * 100) : 0}% du total`]);
  ws.addRow(['Priorité urgente', urgent, 'Activités signalées urgentes']);
  ws.addRow(['Activités verrouillées', locked, 'Activités figées par la direction']);

  ws.addRow([]);
  const catHeader = ws.addRow(['Catégorie', 'Nombre d’activités', 'Part (%)', '', '']);
  styleHeaderRow(catHeader);

  const byCat = new Map<string, number>();
  activities.forEach((a) => {
    byCat.set(a.categoryName, (byCat.get(a.categoryName) || 0) + 1);
  });
  Array.from(byCat.entries())
    .sort((a, b) => b[1] - a[1])
    .forEach(([cat, count]) => {
      ws.addRow([cat, count, total > 0 ? `${Math.round((count / total) * 100)}%` : '0%']);
    });

  ws.addRow([]);
  const colHeader = ws.addRow(['Collaborateur', 'Équipe(s)', 'Activités', 'Validées', 'Part (%)']);
  styleHeaderRow(colHeader);

  const activeUsers = directory.filter((u) => u.status === 'active');
  activeUsers.forEach((user) => {
    const uActs = activities.filter((a) => a.authorId === user.uid);
    const uVal = uActs.filter((a) => a.status === 'validated').length;
    ws.addRow([
      user.displayName,
      teamNamesFor(user.teamIds, teams),
      uActs.length,
      uVal,
      total > 0 ? `${Math.round((uActs.length / total) * 100)}%` : '0%',
    ]);
  });

  ws.columns = [
    { width: 28 },
    { width: 26 },
    { width: 22 },
    { width: 16 },
    { width: 16 },
  ];
}

export async function generateExcelWorkbookBuffer(params: ExcelBuildParams): Promise<ArrayBuffer> {
  const { default: ExcelJSRuntime } = await import('exceljs');
  const wb = new ExcelJSRuntime.Workbook();
  wb.creator = 'Capfinances';
  wb.created = new Date();

  const usedNames = new Set<string>();

  if (params.format === 'A' || params.format === 'C') {
    addActivitiesSheet(
      wb,
      sanitizeSheetName('Tableau général', usedNames),
      params.activities,
      params.teams,
      params.periodLabel
    );
  }

  if (params.format === 'B' || params.format === 'C') {
    const authorMap = new Map<string, { name: string; list: Activity[] }>();
    params.activities.forEach((act) => {
      const existing = authorMap.get(act.authorId);
      if (existing) {
        existing.list.push(act);
      } else {
        authorMap.set(act.authorId, { name: act.authorName, list: [act] });
      }
    });

    if (authorMap.size === 0) {
      addActivitiesSheet(
        wb,
        sanitizeSheetName('Aucune donnée', usedNames),
        [],
        params.teams,
        params.periodLabel
      );
    } else {
      Array.from(authorMap.values()).forEach((entry) => {
        addActivitiesSheet(
          wb,
          sanitizeSheetName(entry.name, usedNames),
          entry.list,
          params.teams,
          params.periodLabel
        );
      });
    }
  }

  if (params.format === 'C') {
    addStatsSheet(
      wb,
      params.activities,
      params.directory,
      params.teams,
      params.periodLabel,
      usedNames
    );
  }

  return await wb.xlsx.writeBuffer();
}

export async function downloadExcelFile(params: ExcelBuildParams): Promise<number> {
  const buffer = await generateExcelWorkbookBuffer(params);
  const blob = new Blob([buffer], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  const safePeriod = params.startDate && params.endDate ? `${params.startDate}_${params.endDate}` : 'export';
  a.href = url;
  a.download = `Capfinances_Format-${params.format}_${safePeriod}.xlsx`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
  return params.activities.length;
}
