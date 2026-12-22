import '../../styles/base.css';
import '../../styles/components.css';
import '../../styles/setup.css';
import '../../styles/quiz.css';
import '../../styles/display.css';
import '../../styles/race.css';
import '../../styles/tree.css';
import { DisplayApp } from './app';

const root = document.getElementById('app');
if (root) new DisplayApp(root);
