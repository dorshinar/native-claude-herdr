// `gpui-base` and `gpui-kit` as builders that remember (see tree.mjs).
import { field } from './focus.mjs';
import { maker } from './tree.mjs';

// A text field's state is a thing of its own, not an element: it holds its text and says
// when the keyboard comes and goes (focus.mjs).
const fieldState = { new: (opts = {}) => field(opts.value ?? '') };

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
  InputState = fieldState,
  TextView = maker('TextView'),
  Popup = maker('Popup'),
  TextareaState = fieldState,
  Textarea = maker('Textarea'),
  EditorState = maker('EditorState'),
  Editor = maker('Editor'),
  ScrollHandle = maker('ScrollHandle');
export class View {}
