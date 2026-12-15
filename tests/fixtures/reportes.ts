import { mkdir, writeFile } from 'node:fs/promises'
import { join } from 'node:path'

export const reportesSources = {
  'src/main.ts': "import Reportes from './Reportes.vue'\n",
  'src/Reportes.vue': '<script setup lang="ts">\nimport { listar } from \'./reportes\'\n</script>\n',
  'src/reportes.ts': 'export const listar = () => []\n',
  'src/pendiente.ts': "import './faltante'\n"
}

export async function writeReportesFixture(root: string): Promise<void> {
  await mkdir(join(root, 'src'), { recursive: true })
  for (const [file, text] of Object.entries(reportesSources)) {
    await writeFile(join(root, file), text)
  }
  await writeFile(join(root, '.env'), 'TOKEN=CONTROL_FICTICIO_REPORTES\n')
}
