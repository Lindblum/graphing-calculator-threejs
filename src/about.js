// Options → About (threejs-ui): what this is, which build, what it's made with and from, and what stays on the device,
// as a well's rows: [name, value, 0 (as many lines as it takes)]. The version, commit and date come from the build (vite.config.js).

import { REVISION } from 'three';
import { version as REACT } from 'react';

const { version, commit, date } = __BUILD__;

// (no Source row: the project isn't in a repository yet)
export const aboutRows = (title) => [
  [title, '2D, 3D, polar and complex graphs, with sliders and time', 0],
  ['Version', commit ? `${version} (${commit}), ${date}` : `${version} (development)`, 0],
  ['Built With', `three.js r${REVISION}, React ${REACT}, MediaPipe, Lineicons`, 0],
  ['Assets', 'Sky: ESO/S. Brunier (CC BY 4.0), recoloured. Face model: MediaPipe (Google)', 0],
  ['Privacy', 'The camera, if you turn it on, is read on this device and never sent. Graphs and settings are kept in this browser; a link you copy holds the whole graph', 0],
];
