// `gpui-base` and `gpui-kit` as builders that remember (see tree.mjs).
import { maker } from './tree.mjs';

export const h_flex = maker('h_flex'),
  v_flex = maker('v_flex'),
  div = maker('div'),
  svg = maker('svg'),
  image = maker('image'),
  list = maker('list'),
  uniform_list = maker('uniform_list'),
  v_virtual_list = maker('v_virtual_list'),
  h_virtual_list = maker('h_virtual_list'),
  PathBuilder = maker('PathBuilder'),
  Input = maker('Input'),
  InputState = maker('InputState'),
  TextView = maker('TextView'),
  Popup = maker('Popup'),
  TextareaState = maker('TextareaState'),
  Textarea = maker('Textarea'),
  EditorState = maker('EditorState'),
  Editor = maker('Editor'),
  ScrollHandle = maker('ScrollHandle');
export class View {}
