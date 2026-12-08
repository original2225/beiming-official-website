# 构建模型：本地先编译，镜像只负责打包。
#
# 为什么不改成多阶段自编译：容器内要联网拉全套 maven 依赖，本机已有
# 离线仓库（C:/Users/15780/dev/apache-maven-3.9.16 + ~/.m2），改多阶段会把
# 一次 40 秒的本地打包变成一次不可控的联网构建。取舍是保本地编译。
#
# 代价是「改了代码但忘了打包」会静默把旧 jar 拷进镜像 —— 2026-11-29 和
# 2026-12-08 各踩一次，两次都是「build 成功、容器 healthy、行为还是旧的」。
# 所以下面加一道构建期闸门：src 里任一文件比 jar 新就直接失败并打印指引。
# 判据是 mtime，不依赖任何网络。

FROM eclipse-temurin:21-jre-alpine AS fresh-check
WORKDIR /fresh-check
COPY src ./src
COPY target/unified-backend-service-0.1.0-SNAPSHOT.jar ./app.jar
RUN set -e; \
    stale=$(find src -type f -newer app.jar -print -quit); \
    if [ -n "$stale" ]; then \
      echo "=========================================================="; \
      echo " 构建中止：源码比 jar 新，这个 jar 是旧的。"; \
      echo " 更新的文件：$stale"; \
      echo ""; \
      echo " 先在 backend/ 下重新打包，再跑 docker compose build backend："; \
      echo "   java -classpath \"C:/Users/15780/dev/apache-maven-3.9.16/boot/plexus-classworlds-2.11.0.jar\" \\"; \
      echo "     -Dclassworlds.conf=\"C:/Users/15780/dev/apache-maven-3.9.16/bin/m2.conf\" \\"; \
      echo "     -Dmaven.home=\"C:/Users/15780/dev/apache-maven-3.9.16\" \\"; \
      echo "     -Dmaven.multiModuleProjectDirectory=\"<repo>/backend\" \\"; \
      echo "     org.codehaus.plexus.classworlds.launcher.Launcher -B package -DskipTests"; \
      echo "=========================================================="; \
      exit 1; \
    fi; \
    echo "jar 不早于全部源码，继续打包。"

FROM eclipse-temurin:21-jre-alpine
WORKDIR /app
# 从闸门阶段取 jar：这样 fresh-check 一定先执行，不会被当成无用阶段跳过。
COPY --from=fresh-check /fresh-check/app.jar /app/unified-backend-service.jar
EXPOSE 8135
HEALTHCHECK --interval=20s --timeout=5s --start-period=40s --retries=5 CMD ["sh", "-c", "wget -q -O - http://127.0.0.1:8135/api/v1/unified-backend/health | grep -q '\"code\":0'"]
ENTRYPOINT ["java", "-jar", "/app/unified-backend-service.jar"]