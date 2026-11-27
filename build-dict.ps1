function JsStr($s) {
    # single-line JS string literal, escaping backslash, double quote, control chars
    $sb = New-Object System.Text.StringBuilder
    foreach ($ch in $s.ToCharArray()) {
        switch ([int][char]$ch) {
            34  { [void]$sb.Append('\"') }       # "
            92  { [void]$sb.Append('\\') }       # \
            8   { [void]$sb.Append('\b') }       # backspace
            9   { [void]$sb.Append('\t') }       # tab
            10  { [void]$sb.Append('\n') }       # \n
            13  { [void]$sb.Append('\r') }       # \r
            12  { [void]$sb.Append('\f') }       # formfeed
            default { [void]$sb.Append($ch) }
        }
    }
    return '"' + $sb.ToString() + '"'
}

function JsValue($obj) {
    # Convert arbitrary PSCustomObject to a JS literal
    if ($null -eq $obj) { return 'null' }
    if ($obj -is [System.Management.Automation.PSCustomObject] -or $obj -is [System.Collections.IDictionary]) {
        $parts = @()
        $props = if ($obj -is [System.Collections.IDictionary]) { $obj.Keys } else { $obj.PSObject.Properties }
        foreach ($prop in $props) {
            $k = if ($obj -is [System.Collections.IDictionary]) { $prop } else { $prop.Name }
            $v = if ($obj -is [System.Collections.IDictionary]) { $obj[$prop] } else { $prop.Value }
            $parts += (JsStr ([string]$k)) + ':' + (JsValue $v)
        }
        return '{' + ($parts -join ',') + '}'
    }
    if ($obj -is [System.Collections.IEnumerable] -and $obj -isnot [string]) {
        $arr = @($obj | ForEach-Object { JsValue $_ })
        return '[' + ($arr -join ',') + ']'
    }
    if ($obj -is [bool]) { return $(if ($obj) { 'true' } else { 'false' }) }
    if ($obj -is [int] -or $obj -is [double] -or $obj -is [long]) { return ([string]$obj) }
    return JsStr ([string]$obj)
}

$dicts = @{
    # —— 语法阶段 ——
    'cpp'          = 'Child_cpp.json'
    'py-code'      = 'Child_python_code.json'
    'py-class'     = 'python-class.json'
    # —— 算法阶段（本站算法用 C++）——
    'cpp-algo'     = 'cpp-algo.json'
    'cpp-stl'      = 'cpp-stl.json'
    # —— 常用函数 ——
    'py-builtin'   = 'python-builtin.json'
    'py-string'    = 'python-string.json'
    'py-array'     = 'python-array.json'
    'py-set'       = 'python-set.json'
    'py-math'      = 'python-math.json'
    'py-turtle'    = 'Child_python_turtle_code.json'
    'py-tkinter'   = 'python-tkinter.json'
    'py-pgzero'    = 'python-pgzero.json'
    'py-file'      = 'python-file.json'
    'py-date'      = 'python-date.json'
    'py-sys'       = 'python-sys.json'
}

$dir = Join-Path $PSScriptRoot 'dictionaries'
$out = New-Object System.Collections.Generic.List[string]
[void]$out.Add('/* eslint-disable */')
[void]$out.Add('// 词库数据(内嵌)来源: https://github.com/RealKai42/qwerty-learner  public/dicts/  (AGPL-3.0)')
[void]$out.Add('// 每个词条格式: { name: string; trans: string[] }')
[void]$out.Add('export interface QwertyDictItem { name: string; trans: string[] }')
[void]$out.Add('export type QwertyDictKey = keyof typeof DICTIONARIES;')
[void]$out.Add('export const DICTIONARIES: Record<string, QwertyDictItem[]> = {')
foreach ($kv in $dicts.GetEnumerator()) {
    $path = Join-Path $dir $kv.Value
    $data = Get-Content -Raw -Encoding UTF8 $path | ConvertFrom-Json
    # 键名必须加引号：py-string / py-code 这类含连字符的键名不加引号会导致 JS 语法错误
    [void]$out.Add(("  '{0}': {1}," -f $kv.Key, (JsValue $data)))
}
[void]$out.Add('};')
$utf8NoBom = New-Object System.Text.UTF8Encoding($false)
[System.IO.File]::WriteAllLines((Join-Path $PSScriptRoot 'dictionaries.ts'), $out.ToArray(), $utf8NoBom)
Write-Output ("Wrote dictionaries.ts with {0} dicts" -f $dicts.Count)