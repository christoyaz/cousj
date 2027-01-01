-- A table that cannot fit the page as a table is printed as one entry a row. LaTeX never splits a row over two
-- pages, so a cell of many hundred characters is cut at the foot of the page, and nine or more columns leave a
-- few letters a line. The first cell names the entry; each other cell follows its column's heading.
local WIDE = 9
local CROWDED = 6 -- columns that leave too little room beside a long cell
local TALL = 600
local LONG = 200

local function length(cell)
  return utf8.len(pandoc.utils.stringify(pandoc.Div(cell))) or 0
end

-- A long identifier of the catalogues (an error's reason) may break after an underscore, or it leaves the page.
local function breakable(word)
  if #word.text < 30 or not word.text:find('_') then
    return nil
  end
  local out = {}
  for part in word.text:gmatch('[^_]*_?') do
    if part ~= '' then
      out[#out + 1] = pandoc.Str(part)
      out[#out + 1] = pandoc.RawInline('latex', '\\allowbreak{}')
    end
  end
  return out
end

function Table(element)
  local table_ = pandoc.utils.to_simple_table(element)
  local longest = 0
  for _, row in ipairs(table_.rows) do
    for _, cell in ipairs(row) do
      longest = math.max(longest, length(cell))
    end
  end
  local columns = #table_.headers
  if columns < WIDE and longest <= TALL and (columns < CROWDED or longest <= LONG) then
    return element:walk({ Str = breakable })
  end
  local entries = {}
  for _, row in ipairs(table_.rows) do
    local inlines = pandoc.Inlines({ pandoc.Strong(pandoc.utils.blocks_to_inlines(row[1])) })
    local separator = pandoc.Inlines({ pandoc.LineBreak() })
    for column = 2, #row do
      if length(row[column]) > 0 then
        inlines:extend(length(row[column]) > LONG and { pandoc.LineBreak() } or separator)
        local heading = pandoc.utils.stringify(pandoc.Div(table_.headers[column]))
        inlines:insert(pandoc.Emph({ pandoc.Str(heading .. ':') }))
        inlines:insert(pandoc.Space())
        inlines:extend(pandoc.utils.blocks_to_inlines(row[column]))
        separator = pandoc.Inlines({ pandoc.Space(), pandoc.Str('·'), pandoc.Space() })
      end
    end
    entries[#entries + 1] = pandoc.Para(inlines):walk({ Str = breakable })
  end
  return entries
end
