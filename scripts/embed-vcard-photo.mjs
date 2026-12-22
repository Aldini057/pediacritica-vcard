/**
 * Embeds a JPEG logo (< 40 KB) as a Base64 PHOTO property into a vCard 3.0 (.vcf) file
 * following RFC 2426 line folding (75 octets/chars per line with CRLF + single space).
 *
 * Usage:
 *   node scripts/embed-vcard-photo.mjs <target.vcf> <logo.jpg>
 */
import fs from 'node:fs';
import path from 'node:path';

const MAX_BYTES = 40 * 1024;

function foldVCardLine(line, width = 75) {
  const chunks = [];
  let remaining = line;
  let first = true;
  while (remaining.length > 0) {
    const limit = first ? width : width - 1;
    chunks.push((first ? '' : ' ') + remaining.slice(0, limit));
    remaining = remaining.slice(limit);
    first = false;
  }
  return chunks.join('\r\n');
}

function main() {
  const [vcfArg, imgArg] = process.argv.slice(2);
  if (!vcfArg || !imgArg) {
    console.error('Uso: node scripts/embed-vcard-photo.mjs <ruta-archivo.vcf> <ruta-logo.jpg>');
    process.exit(1);
  }

  const vcfPath = path.resolve(vcfArg);
  const imgPath = path.resolve(imgArg);

  if (!fs.existsSync(vcfPath)) {
    console.error(`No se encontró el archivo vCard: ${vcfPath}`);
    process.exit(1);
  }
  if (!fs.existsSync(imgPath)) {
    console.error(`No se encontró la imagen JPEG: ${imgPath}`);
    process.exit(1);
  }

  const imgBuffer = fs.readFileSync(imgPath);
  if (imgBuffer.length >= MAX_BYTES) {
    console.error(
      `La imagen pesa ${(imgBuffer.length / 1024).toFixed(1)} KB. Debe pesar menos de 40 KB para compatibilidad iOS/Android.`
    );
    process.exit(1);
  }
  if (imgBuffer[0] !== 0xff || imgBuffer[1] !== 0xd8) {
    console.error('El archivo de imagen no parece ser un JPEG válido (falta encabezado FF D8).');
    process.exit(1);
  }

  const b64 = imgBuffer.toString('base64');
  const photoLine = foldVCardLine(`PHOTO;ENCODING=b;TYPE=JPEG:${b64}`, 75);

  const rawVcf = fs.readFileSync(vcfPath, 'utf8');
  const lines = rawVcf.replace(/\r?\n /g, '').split(/\r?\n/);

  const filtered = lines.filter((line) => line.length > 0 && !line.startsWith('PHOTO;'));
  const endIdx = filtered.findIndex((line) => line.trim().toUpperCase() === 'END:VCARD');
  if (endIdx === -1) {
    console.error('El archivo vCard no contiene END:VCARD.');
    process.exit(1);
  }

  filtered.splice(endIdx, 0, photoLine);
  const output = filtered.join('\r\n') + '\r\n';
  fs.writeFileSync(vcfPath, output, 'utf8');
  console.log(
    `OK: PHOTO incrustada (${(imgBuffer.length / 1024).toFixed(1)} KB) en ${path.basename(vcfPath)}`
  );
}

main();
