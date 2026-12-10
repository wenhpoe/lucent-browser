using System;
using System.Diagnostics;
using System.Drawing;
using System.Drawing.Drawing2D;
using System.IO;
using System.IO.Compression;
using System.Reflection;
using System.Text;
using System.Threading;
using System.Threading.Tasks;
using System.Windows.Forms;

[assembly: AssemblyTitle("Lucent Browser Setup")]
[assembly: AssemblyDescription("Lucent Browser — AI 原生液态玻璃浏览器安装程序")]
[assembly: AssemblyCompany("Lucent Studio")]
[assembly: AssemblyProduct("Lucent Browser")]
[assembly: AssemblyVersion("1.0.3.0")]
[assembly: AssemblyFileVersion("1.0.3.0")]

namespace LucentSetupBootstrapper
{
    internal sealed class BoundedSubStream : Stream
    {
        private readonly Stream _baseStream;
        private readonly long _offset;
        private readonly long _length;
        private long _position;

        public BoundedSubStream(Stream baseStream, long offset, long length)
        {
            _baseStream = baseStream;
            _offset = offset;
            _length = length;
            _position = 0;
            _baseStream.Seek(_offset, SeekOrigin.Begin);
        }

        public override bool CanRead { get { return true; } }
        public override bool CanSeek { get { return true; } }
        public override bool CanWrite { get { return false; } }
        public override long Length { get { return _length; } }

        public override long Position
        {
            get { return _position; }
            set { Seek(value, SeekOrigin.Begin); }
        }

        public override int Read(byte[] buffer, int offset, int count)
        {
            long remaining = _length - _position;
            if (remaining <= 0) return 0;
            int toRead = (int)Math.Min(count, remaining);
            _baseStream.Seek(_offset + _position, SeekOrigin.Begin);
            int read = _baseStream.Read(buffer, offset, toRead);
            _position += read;
            return read;
        }

        public override long Seek(long offset, SeekOrigin origin)
        {
            long next;
            if (origin == SeekOrigin.Begin) next = offset;
            else if (origin == SeekOrigin.Current) next = _position + offset;
            else next = _length + offset;
            if (next < 0 || next > _length) throw new ArgumentOutOfRangeException("offset");
            _position = next;
            return _position;
        }

        public override void Flush() { }
        public override void SetLength(long value) { throw new NotSupportedException(); }
        public override void Write(byte[] buffer, int offset, int count) { throw new NotSupportedException(); }
    }

    internal sealed class GlassPreloaderForm : Form
    {
        private float _progress = 0.04f;
        private string _status = "正在准备 Lucent Browser 安装环境...";
        private readonly Icon _appIcon;

        public GlassPreloaderForm()
        {
            FormBorderStyle = FormBorderStyle.None;
            StartPosition = FormStartPosition.CenterScreen;
            ShowInTaskbar = true;
            Text = "Lucent Browser Setup";
            ClientSize = new Size(392, 124);
            DoubleBuffered = true;
            BackColor = Color.FromArgb(20, 22, 32);
            TopMost = false;

            try
            {
                _appIcon = Icon.ExtractAssociatedIcon(Application.ExecutablePath);
                if (_appIcon != null) Icon = _appIcon;
            }
            catch { }

            Region = BuildRoundedRegion(ClientSize.Width, ClientSize.Height, 22);
        }

        private static Region BuildRoundedRegion(int w, int h, int radius)
        {
            int d = radius * 2;
            var gp = new GraphicsPath();
            gp.AddArc(0, 0, d, d, 180, 90);
            gp.AddArc(w - d, 0, d, d, 270, 90);
            gp.AddArc(w - d, h - d, d, d, 0, 90);
            gp.AddArc(0, h - d, d, d, 90, 90);
            gp.CloseFigure();
            return new Region(gp);
        }

        public void SetProgress(float p, string status)
        {
            if (IsDisposed) return;
            if (InvokeRequired)
            {
                try { BeginInvoke(new Action<float, string>(SetProgress), p, status); } catch { }
                return;
            }
            _progress = Math.Max(0.03f, Math.Min(1.0f, p));
            _status = status;
            Invalidate();
        }

        protected override void OnPaint(PaintEventArgs e)
        {
            Graphics g = e.Graphics;
            g.SmoothingMode = SmoothingMode.AntiAlias;
            g.TextRenderingHint = System.Drawing.Text.TextRenderingHint.ClearTypeGridFit;

            Rectangle rect = new Rectangle(0, 0, ClientSize.Width, ClientSize.Height);
            using (var bgBrush = new LinearGradientBrush(
                rect,
                Color.FromArgb(28, 32, 48),
                Color.FromArgb(16, 18, 28),
                135f))
            {
                g.FillRectangle(bgBrush, rect);
            }

            // Subtle ambient violet/cyan corner glow matching Graphite Obsidian Lucent theme
            using (var glowPath = new GraphicsPath())
            {
                glowPath.AddEllipse(-60, -70, 260, 210);
                using (var pgb = new PathGradientBrush(glowPath))
                {
                    pgb.CenterColor = Color.FromArgb(52, 96, 165, 250);
                    pgb.SurroundColors = new[] { Color.FromArgb(0, 96, 165, 250) };
                    g.FillPath(pgb, glowPath);
                }
            }

            // Crisp optical glass outer hairline border
            using (var borderPath = CreateRoundedPath(new RectangleF(0.75f, 0.75f, ClientSize.Width - 1.5f, ClientSize.Height - 1.5f), 21f))
            using (var borderPen = new Pen(Color.FromArgb(62, 255, 255, 255), 1.2f))
            {
                g.DrawPath(borderPen, borderPath);
            }

            // App Icon Medallion
            Rectangle iconBox = new Rectangle(22, 24, 48, 48);
            using (var medPath = CreateRoundedPath(iconBox, 14f))
            using (var medFill = new SolidBrush(Color.FromArgb(30, 255, 255, 255)))
            using (var medPen = new Pen(Color.FromArgb(56, 255, 255, 255), 1f))
            {
                g.FillPath(medFill, medPath);
                g.DrawPath(medPen, medPath);
            }
            if (_appIcon != null)
            {
                g.DrawIcon(_appIcon, new Rectangle(28, 30, 36, 36));
            }

            // Title & Status
            using (var titleFont = new Font("Segoe UI Variable Display", 13.5f, FontStyle.Bold, GraphicsUnit.Point))
            using (var subFont = new Font("Microsoft YaHei UI", 8.8f, FontStyle.Regular, GraphicsUnit.Point))
            using (var pctFont = new Font("Consolas", 9f, FontStyle.Bold, GraphicsUnit.Point))
            using (var whiteBrush = new SolidBrush(Color.FromArgb(245, 248, 255)))
            using (var mutedBrush = new SolidBrush(Color.FromArgb(175, 186, 210)))
            {
                g.DrawString("Lucent Browser", titleFont, whiteBrush, new PointF(84, 24));
                g.DrawString(_status, subFont, mutedBrush, new PointF(84, 52));
                string pctStr = string.Format("{0}%", (int)Math.Round(_progress * 100));
                SizeF pctSize = g.MeasureString(pctStr, pctFont);
                g.DrawString(pctStr, pctFont, mutedBrush, new PointF(ClientSize.Width - 24 - pctSize.Width, 30));
            }

            // Recessed progress track + iridescent gradient fill
            RectangleF trackRect = new RectangleF(22, 92, ClientSize.Width - 44, 8);
            using (var trackPath = CreateRoundedPath(trackRect, 4f))
            using (var trackBrush = new SolidBrush(Color.FromArgb(36, 255, 255, 255)))
            {
                g.FillPath(trackBrush, trackPath);
            }

            float fillW = Math.Max(14f, trackRect.Width * _progress);
            RectangleF fillRect = new RectangleF(trackRect.X, trackRect.Y, fillW, trackRect.Height);
            using (var fillPath = CreateRoundedPath(fillRect, 4f))
            using (var fillBrush = new LinearGradientBrush(
                trackRect,
                Color.FromArgb(96, 165, 250),
                Color.FromArgb(244, 176, 151),
                0f))
            {
                ColorBlend cb = new ColorBlend(3);
                cb.Colors = new[] {
                    Color.FromArgb(96, 165, 250),
                    Color.FromArgb(167, 139, 250),
                    Color.FromArgb(94, 234, 212)
                };
                cb.Positions = new[] { 0f, 0.55f, 1f };
                fillBrush.InterpolationColors = cb;
                g.FillPath(fillBrush, fillPath);
            }
        }

        private static GraphicsPath CreateRoundedPath(RectangleF r, float radius)
        {
            float d = radius * 2f;
            var gp = new GraphicsPath();
            gp.AddArc(r.X, r.Y, d, d, 180, 90);
            gp.AddArc(r.Right - d, r.Y, d, d, 270, 90);
            gp.AddArc(r.Right - d, r.Bottom - d, d, d, 0, 90);
            gp.AddArc(r.X, r.Bottom - d, d, d, 90, 90);
            gp.CloseFigure();
            return gp;
        }
    }

    internal static class Program
    {
        private static readonly byte[] MagicBytes = Encoding.ASCII.GetBytes("LUCENTFX");

        [STAThread]
        private static int Main(string[] args)
        {
            Application.EnableVisualStyles();
            Application.SetCompatibleTextRenderingDefault(false);

            string selfExe = Application.ExecutablePath;
            var form = new GlassPreloaderForm();
            int exitCode = 0;

            form.Shown += (s, e) =>
            {
                Task.Run(() =>
                {
                    try
                    {
                        string tempDir = Path.Combine(
                            Path.GetTempPath(),
                            "LucentSetup-" + Guid.NewGuid().ToString("N").Substring(0, 8)
                        );
                        Directory.CreateDirectory(tempDir);

                        using (var fs = new FileStream(selfExe, FileMode.Open, FileAccess.Read, FileShare.Read))
                        {
                            if (fs.Length < 24)
                                throw new InvalidDataException("安装包文件不完整。");

                            fs.Seek(-24, SeekOrigin.End);
                            byte[] footer = new byte[24];
                            int readFooter = fs.Read(footer, 0, 24);
                            if (readFooter != 24)
                                throw new InvalidDataException("无法读取安装包尾部元数据。");

                            for (int i = 0; i < 8; i++)
                            {
                                if (footer[16 + i] != MagicBytes[i])
                                    throw new InvalidDataException("安装包校验失败（未检测到 Lucent 压缩载荷）。");
                            }

                            long payloadOffset = BitConverter.ToInt64(footer, 0);
                            long payloadLength = BitConverter.ToInt64(footer, 8);
                            if (payloadOffset <= 0 || payloadLength <= 0 || payloadOffset + payloadLength > fs.Length - 24)
                                throw new InvalidDataException("安装包载荷偏移量无效。");

                            using (var sub = new BoundedSubStream(fs, payloadOffset, payloadLength))
                            using (var archive = new ZipArchive(sub, ZipArchiveMode.Read, true))
                            {
                                long totalBytes = 0;
                                foreach (var entry in archive.Entries)
                                {
                                    totalBytes += entry.Length;
                                }
                                if (totalBytes <= 0) totalBytes = 1;

                                long extractedBytes = 0;
                                byte[] copyBuf = new byte[128 * 1024];
                                int lastTick = 0;

                                foreach (var entry in archive.Entries)
                                {
                                    string cleanRel = entry.FullName.Replace('/', Path.DirectorySeparatorChar);
                                    if (string.IsNullOrEmpty(cleanRel)) continue;

                                    string fullOut = Path.GetFullPath(Path.Combine(tempDir, cleanRel));
                                    if (!fullOut.StartsWith(Path.GetFullPath(tempDir), StringComparison.OrdinalIgnoreCase))
                                        continue;

                                    if (cleanRel.EndsWith(Path.DirectorySeparatorChar.ToString()))
                                    {
                                        Directory.CreateDirectory(fullOut);
                                        continue;
                                    }

                                    string parent = Path.GetDirectoryName(fullOut);
                                    if (!string.IsNullOrEmpty(parent)) Directory.CreateDirectory(parent);

                                    using (var es = entry.Open())
                                    using (var os = new FileStream(fullOut, FileMode.Create, FileAccess.Write, FileShare.None))
                                    {
                                        int n;
                                        while ((n = es.Read(copyBuf, 0, copyBuf.Length)) > 0)
                                        {
                                            os.Write(copyBuf, 0, n);
                                            extractedBytes += n;
                                            int now = Environment.TickCount;
                                            if (now - lastTick >= 45)
                                            {
                                                lastTick = now;
                                                float ratio = (float)extractedBytes / (float)totalBytes;
                                                form.SetProgress(0.05f + ratio * 0.87f, "正在解压 Lucent Browser 安装组件...");
                                            }
                                        }
                                    }
                                }
                            }
                        }

                        form.SetProgress(0.96f, "正在启动 Liquid Glass 安装向导...");
                        string exePath = Path.Combine(tempDir, "Lucent.exe");
                        if (!File.Exists(exePath))
                            throw new FileNotFoundException("解压后未找到 Lucent.exe", exePath);

                        string readyFile = Path.Combine(tempDir, ".installer-ready");
                        var quotedExtra = new System.Text.StringBuilder();
                        foreach (string a in args)
                        {
                            if (string.IsNullOrEmpty(a)) continue;
                            quotedExtra.Append(' ');
                            if (a.IndexOfAny(new[] { ' ', '\t', '"' }) >= 0)
                                quotedExtra.Append('"').Append(a.Replace("\"", "\\\"")).Append('"');
                            else
                                quotedExtra.Append(a);
                        }
                        string extraArgs = quotedExtra.ToString();
                        var psi = new ProcessStartInfo
                        {
                            FileName = exePath,
                            Arguments = string.Format(
                                "--installer --payload-dir=\"{0}\" --ready-file=\"{1}\" --setup-exe=\"{2}\"{3}",
                                tempDir,
                                readyFile,
                                selfExe,
                                extraArgs
                            ),
                            WorkingDirectory = Path.GetTempPath(),
                            UseShellExecute = false
                        };
                        var proc = Process.Start(psi);

                        // Wait seamlessly until Electron Liquid Glass Installer signals ready-to-show (up to 6s)
                        for (int i = 0; i < 150; i++)
                        {
                            if (File.Exists(readyFile) || (proc != null && proc.HasExited)) break;
                            Thread.Sleep(40);
                        }
                        form.SetProgress(1.0f, "安装向导已就绪");
                        Thread.Sleep(100);
                        try
                        {
                            form.BeginInvoke(new Action(() =>
                            {
                                form.ShowInTaskbar = false;
                                form.Hide();
                            }));
                        }
                        catch { }

                        // Wait silently for installer UI to close, then cleanly remove tempDir with zero leftovers
                        if (proc != null)
                        {
                            proc.WaitForExit();
                        }
                        for (int attempt = 0; attempt < 10; attempt++)
                        {
                            if (!Directory.Exists(tempDir)) break;
                            try
                            {
                                Directory.Delete(tempDir, true);
                                break;
                            }
                            catch
                            {
                                Thread.Sleep(450);
                            }
                        }
                    }
                    catch (Exception ex)
                    {
                        exitCode = 1;
                        MessageBox.Show(
                            "无法启动 Lucent Browser 安装程序：\n\n" + ex.Message,
                            "Lucent Browser Setup",
                            MessageBoxButtons.OK,
                            MessageBoxIcon.Error
                        );
                    }
                    finally
                    {
                        try { form.BeginInvoke(new Action(form.Close)); } catch { }
                    }
                });
            };

            Application.Run(form);
            return exitCode;
        }
    }
}
