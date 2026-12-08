FROM maven:3.9-eclipse-temurin-17 AS build
WORKDIR /work
COPY apps/backends/spring/pom.xml ./apps/backends/spring/pom.xml
COPY apps/backends/spring/src/ ./apps/backends/spring/src/
RUN mvn -B -f apps/backends/spring/pom.xml -DskipTests package

FROM eclipse-temurin:17-jre-jammy
WORKDIR /app
COPY --from=build /work/apps/backends/spring/target/dzone-spring-backend-0.1.0.jar /app/spring.jar
ENV SERVER_PORT=3200 DZONE_STORAGE_MODE=shared DZONE_SHARED_SQLITE_PATH=/data/platform.sqlite
USER 10001:10001
EXPOSE 3200
ENTRYPOINT ["java", "-jar", "/app/spring.jar"]
