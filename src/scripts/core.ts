// Runs on every page: boots TAIMA OS, and on the home page the laptop opening.
import { bootOs } from './os';
import { runIntro } from './intro';

document.documentElement.classList.add('js');
bootOs();
runIntro();
