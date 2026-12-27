-- Turns each mermaid block into its picture (tools/docs/pdf.ts, design 09 §9.4). It runs twice: the first pass
-- (--to=native) writes each diagram to dist/docs/diagrams, under the SHA-1 of its text; a container then draws
-- them; the build pass puts the picture where the block stood.

local FOLDER = 'dist/docs/diagrams/'

local function exists(path)
  local file = io.open(path, 'rb')
  if file == nil then
    return false
  end
  file:close()
  return true
end

function CodeBlock(block)
  if not block.classes:includes('mermaid') then
    return nil
  end
  local name = FOLDER .. pandoc.utils.sha1(block.text)
  if FORMAT == 'native' then
    local file = assert(io.open(name .. '.mmd', 'w'))
    file:write(block.text, '\n')
    file:close()
    return nil
  end
  if not exists(name .. '.pdf') then
    error('a mermaid diagram has no picture: ' .. block.text:sub(1, 80))
  end
  return pandoc.Para({ pandoc.Image({}, name .. '.pdf') })
end
