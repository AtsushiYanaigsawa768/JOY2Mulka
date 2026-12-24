import { saveAs } from 'file-saver';
import JSZip from 'jszip';
import { OutputFiles, GlobalSettings } from '../types';

/** 大会名などをファイル名に使えるようにする（/ や : は Windows で使えず、ZIP では階層になる） */
export function safeFileName(name: string): string {
  // eslint-disable-next-line no-control-regex
  const safe = name.replace(/[\\/:*?"<>|\x00-\x1f]/g, '_').replace(/^[.\s]+|[.\s]+$/g, '');
  return safe || 'Startlist';
}

/** 1 つずつ保存するときのファイル名。先頭に出力フォルダ名（空なら大会名）を付ける */
export function prefixedFileName(settings: GlobalSettings, name: string): string {
  const prefix = settings.outputFolder || settings.competitionName;
  return prefix ? `${prefix}_${name}` : name;
}

/**
 * Download a single text file
 */
export function downloadFile(content: string, filename: string, mimeType: string = 'text/plain') {
  const blob = new Blob([content], { type: `${mimeType};charset=utf-8` });
  saveAs(blob, safeFileName(filename));
}

/**
 * Download a binary Blob file
 */
export function downloadBlob(blob: Blob, filename: string) {
  saveAs(blob, safeFileName(filename));
}

/**
 * Download all files as a ZIP
 */
export async function downloadAllAsZip(
  files: OutputFiles,
  settings: GlobalSettings
): Promise<void> {
  const zip = new JSZip();
  const folderName = safeFileName(settings.outputFolder || settings.competitionName);

  // Create folder
  const folder = zip.folder(folderName);
  if (!folder) {
    throw new Error('ZIP の中にフォルダを作れませんでした');
  }

  // Add text files
  folder.file('Startlist.csv', files.mulkaCsv);
  folder.file('Role_Startlist.csv', files.roleCsv);
  folder.file('Public_Startlist.tex', files.publicTex);
  folder.file('Role_Startlist.tex', files.roleTex);
  folder.file('Class_Summary.csv', files.classSummaryCsv);
  if (files.drawRecord) folder.file('Draw_Record.txt', files.drawRecord);

  // Add binary DOCX files
  folder.file('Public_Startlist.docx', files.publicDocx);
  folder.file('Role_Startlist.docx', files.roleDocx);

  // 役職別スタートリスト（救護・スタート・フィニッシュ × 複数の並び順）
  const roleFolder = folder.folder('RoleStartlists');
  if (roleFolder) {
    for (const variant of files.roleVariants || []) {
      roleFolder.file(`${variant.fileBase}.tex`, variant.tex);
      roleFolder.file(`${variant.fileBase}.csv`, variant.csv);
    }
  }

  // Generate ZIP
  const blob = await zip.generateAsync({ type: 'blob' });
  saveAs(blob, `${folderName}.zip`);
}

/**
 * Download individual output file
 */
export type SingleFileKey = Exclude<keyof OutputFiles, 'roleVariants'>;

export function downloadOutputFile(
  fileType: SingleFileKey,
  files: OutputFiles,
  settings: GlobalSettings
): void {
  const fileConfig: Record<
    SingleFileKey,
    { name: string; mime: string; binary?: boolean }
  > = {
    mulkaCsv: { name: 'Startlist.csv', mime: 'text/csv' },
    roleCsv: { name: 'Role_Startlist.csv', mime: 'text/csv' },
    publicTex: { name: 'Public_Startlist.tex', mime: 'text/x-tex' },
    roleTex: { name: 'Role_Startlist.tex', mime: 'text/x-tex' },
    publicDocx: {
      name: 'Public_Startlist.docx',
      mime: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      binary: true,
    },
    roleDocx: {
      name: 'Role_Startlist.docx',
      mime: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      binary: true,
    },
    classSummaryCsv: { name: 'Class_Summary.csv', mime: 'text/csv' },
    drawRecord: { name: 'Draw_Record.txt', mime: 'text/plain' },
  };

  const config = fileConfig[fileType];
  // Mulka2 は Startlist.csv という名前のファイルだけを読み込むので、これには何も付けない
  const filename = fileType === 'mulkaCsv' ? config.name : prefixedFileName(settings, config.name);

  if (config.binary) {
    downloadBlob(files[fileType] as Blob, filename);
  } else {
    downloadFile(files[fileType] as string, filename, config.mime);
  }
}
