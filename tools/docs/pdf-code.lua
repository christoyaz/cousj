-- Keeps code inside the page (tools/docs/pdf.ts): LaTeX never breaks a line of code by itself, so a long
-- command or path ran off the edge and was cut. A line of a code block longer than the page is wrapped, and
-- each continuation starts with ↪: it belongs to the line above. Inline code may break after a separator.

local WIDTH = 96 -- characters of \footnotesize code on an A4 page with 2.5 cm margins

local function wrap(line)
  local out = {}
  local mark = ''
  while utf8.len(line) > WIDTH - utf8.len(mark) do
    local room = WIDTH - utf8.len(mark)
    local head = line:sub(1, utf8.offset(line, room + 1) - 1)
    local cut = head:match('^.*() ') -- the last space that fits
    if cut == nil or cut < #head / 2 then
      cut = #head
    end
    out[#out + 1] = mark .. line:sub(1, cut)
    line = line:sub(cut + 1)
    mark = '↪ '
  end
  out[#out + 1] = mark .. line
  return table.concat(out, '\n')
end

local function CodeBlock(block)
  local lines = {}
  for line in (block.text .. '\n'):gmatch('([^\n]*)\n') do
    lines[#lines + 1] = wrap(line)
  end
  block.text = table.concat(lines, '\n')
  return block
end

local SPECIAL = {
  ['\\'] = '\\textbackslash{}',
  ['{'] = '\\{',
  ['}'] = '\\}',
  ['$'] = '\\$',
  ['&'] = '\\&',
  ['#'] = '\\#',
  ['%'] = '\\%',
  ['_'] = '\\_',
  ['^'] = '\\textasciicircum{}',
  ['~'] = '\\textasciitilde{}',
  [' '] = '\\ ',
  ['-'] = '-{}', -- no ligature: two dashes of a flag stay two
  ["'"] = '\\textquotesingle{}',
  ['`'] = '\\textasciigrave{}',
}
local BREAK_AFTER = '[/._%-:=,?&|]'

local function Code(code)
  local out = {}
  local points = {}
  for _, point in utf8.codes(code.text) do
    points[#points + 1] = utf8.char(point)
  end
  for i, char in ipairs(points) do
    out[#out + 1] = SPECIAL[char] or char
    -- Never between the two dashes of a flag.
    local dashes = char == '-' and (points[i + 1] == '-' or i == 1)
    if not dashes and (char == ' ' or char:match(BREAK_AFTER)) then
      out[#out + 1] = '\\allowbreak{}'
    end
  end
  return pandoc.RawInline('latex', '\\texttt{' .. table.concat(out) .. '}')
end

-- pandoc reads `<name>` as an HTML tag and LaTeX then drops it (the generated configuration reference holds
-- several). Everything but a comment prints as it was written.
local function keep(element, make)
  if element.format:match('^html') and not element.text:match('^%s*<!%-%-') then
    return make(element.text)
  end
end

local function RawInline(element)
  return keep(element, pandoc.Str)
end

local function RawBlock(element)
  return keep(element, function(text)
    return pandoc.Para({ pandoc.Str(text) })
  end)
end

-- Top down, so that a heading's code is left as pandoc writes it: the PDF's bookmarks take its text.
return {
  {
    traverse = 'topdown',
    Header = function(header)
      return header, false
    end,
    CodeBlock = CodeBlock,
    Code = Code,
    RawInline = RawInline,
    RawBlock = RawBlock,
  },
}
