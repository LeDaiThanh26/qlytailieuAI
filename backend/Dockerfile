
# Stage 1: Build source code bằng Maven
FROM maven:3.9.9-eclipse-temurin-21-alpine AS builder
WORKDIR /build

# Tận dụng cache dependencies
COPY pom.xml .
RUN mvn dependency:go-offline -B

# Copy source code và build JAR
COPY src ./src
RUN mvn clean package -DskipTests

# Stage 2: Runtime image
FROM eclipse-temurin:21-jre-alpine
WORKDIR /app

# Cài curl để phục vụ healthcheck nếu cần
RUN apk add --no-cache curl

# Thêm chứng chỉ CA của TiDB Cloud vào Java truststore
COPY certs/ca.pem /tmp/tidb-ca.pem

RUN keytool -importcert \
    -cacerts \
    -storepass changeit \
    -noprompt \
    -alias tidb-cloud-ca \
    -file /tmp/tidb-ca.pem \
    && rm /tmp/tidb-ca.pem

# Copy file JAR
COPY --from=builder /build/target/*.jar app.jar

EXPOSE 8080

ENTRYPOINT ["java", "-jar", "app.jar"]
