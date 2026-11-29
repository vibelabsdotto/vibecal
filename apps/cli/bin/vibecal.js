#!/usr/bin/env node
import { reportError, run } from "../lib/run.mjs";

const argv = process.argv.slice(2);
run(argv).catch((error) => reportError(error, argv));
