using System;
using System.Diagnostics;
using System.IO;
using System.IO.Compression;
using System.Reflection;
using System.Text;
using System.Windows.Forms;

[assembly: AssemblyTitle("Skills Center")]
[assembly: AssemblyDescription("本地 Agent Skills 发现、读取与分配管理中心")]
[assembly: AssemblyProduct("Skills Center")]
[assembly: AssemblyCompany("Skills Center")]
[assembly: AssemblyVersion("1.0.0.0")]
[assembly: AssemblyFileVersion("1.0.0.0")]

static class Program
{
    private const string AppVersion = "1.0.0";
    private const string AppFolderName = "SkillsCenter";
    private const string ExecutableName = "SkillsCenter.exe";

    [STAThread]
    private static int Main(string[] args)
    {
        try
        {
            string localRoot = Path.Combine(
                Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),
                AppFolderName);
            string appDirectory = Path.Combine(localRoot, "app-" + AppVersion);
            string executablePath = Path.Combine(appDirectory, ExecutableName);
            string readyFile = Path.Combine(appDirectory, ".ready");

            if (!File.Exists(executablePath) || !File.Exists(readyFile))
            {
                appDirectory = ExtractApplication(localRoot, appDirectory);
                executablePath = Path.Combine(appDirectory, ExecutableName);
            }

            ProcessStartInfo startInfo = new ProcessStartInfo();
            startInfo.FileName = executablePath;
            startInfo.WorkingDirectory = appDirectory;
            startInfo.UseShellExecute = false;
            startInfo.Arguments = JoinArguments(args);
            Process.Start(startInfo);
            return 0;
        }
        catch (Exception exception)
        {
            MessageBox.Show(
                "启动 Skills Center 失败：\r\n\r\n" + exception.Message,
                "Skills Center",
                MessageBoxButtons.OK,
                MessageBoxIcon.Error);
            return 1;
        }
    }

    private static string ExtractApplication(string localRoot, string preferredDirectory)
    {
        Directory.CreateDirectory(localRoot);
        string staging = Path.Combine(
            localRoot,
            "staging-" + Process.GetCurrentProcess().Id + "-" + DateTime.UtcNow.Ticks);
        Directory.CreateDirectory(staging);

        try
        {
            using (Stream resource = Assembly.GetExecutingAssembly()
                .GetManifestResourceStream("payload.zip"))
            {
                if (resource == null)
                {
                    throw new InvalidOperationException("安装包中缺少应用资源。");
                }

                using (ZipArchive archive = new ZipArchive(resource, ZipArchiveMode.Read))
                {
                    foreach (ZipArchiveEntry entry in archive.Entries)
                    {
                        string relative = entry.FullName.Replace('/', Path.DirectorySeparatorChar);
                        string target = Path.GetFullPath(Path.Combine(staging, relative));
                        string stagingRoot = Path.GetFullPath(staging) + Path.DirectorySeparatorChar;
                        if (!target.StartsWith(stagingRoot, StringComparison.OrdinalIgnoreCase))
                        {
                            throw new InvalidOperationException("安装包内包含无效路径。");
                        }

                        if (String.IsNullOrEmpty(entry.Name))
                        {
                            Directory.CreateDirectory(target);
                            continue;
                        }

                        string parent = Path.GetDirectoryName(target);
                        if (!String.IsNullOrEmpty(parent))
                        {
                            Directory.CreateDirectory(parent);
                        }
                        entry.ExtractToFile(target, true);
                    }
                }
            }

            File.WriteAllText(Path.Combine(staging, ".ready"), AppVersion);
            string destination = preferredDirectory;
            if (Directory.Exists(destination))
            {
                try
                {
                    Directory.Delete(destination, true);
                }
                catch
                {
                    destination = Path.Combine(
                        localRoot,
                        "app-" + AppVersion + "-" + Process.GetCurrentProcess().Id);
                    if (Directory.Exists(destination))
                    {
                        Directory.Delete(destination, true);
                    }
                }
            }
            Directory.Move(staging, destination);
            return destination;
        }
        catch
        {
            try
            {
                if (Directory.Exists(staging))
                {
                    Directory.Delete(staging, true);
                }
            }
            catch
            {
            }
            throw;
        }
    }

    private static string JoinArguments(string[] args)
    {
        if (args == null || args.Length == 0)
        {
            return String.Empty;
        }

        StringBuilder builder = new StringBuilder();
        for (int index = 0; index < args.Length; index++)
        {
            if (index > 0)
            {
                builder.Append(' ');
            }
            string argument = args[index] ?? String.Empty;
            if (argument.IndexOfAny(new char[] { ' ', '\t', '"' }) >= 0)
            {
                builder.Append('"');
                builder.Append(argument.Replace("\\", "\\\\").Replace("\"", "\\\""));
                builder.Append('"');
            }
            else
            {
                builder.Append(argument);
            }
        }
        return builder.ToString();
    }
}
