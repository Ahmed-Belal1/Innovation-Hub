import { createInterface } from 'node:readline/promises'
import { isolatedPreview } from './isolated.mjs'

const demo = await isolatedPreview({live:true,groq:true})
const terminal = createInterface({ input: process.stdin, output: process.stdout })
try {
  console.log('Temporary Innovation Hub demo at ' + demo.base)
  await terminal.question('Press Enter to close this rehearsal and discard its temporary database.\n')
} finally {
  terminal.close()
  await demo.close()
}
