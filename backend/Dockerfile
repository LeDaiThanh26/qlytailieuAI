# Stage 1: Build source code bằng Maven
FROM maven:3.9.9-eclipse-temurin-21-alpine AS builder
WORKDIR /build

# Tận dụng cache của Docker cho dependencies
COPY pom.xml .
RUN mvn dependency:go-offline -B

# Copy toàn bộ code và build file JAR
COPY src ./src
RUN mvn clean package -DskipTests

# Stage 2: Runtime image gọn nhẹ
FROM eclipse-temurin:21-jre-alpine
WORKDIR /app

# Cài đặt curl để kiểm tra healthcheck (nếu cần)
RUN apk add --no-cache curl

# Tạo thư mục uploads trong container
RUN mkdir -p /app/uploads

# Copy file jar từ build stage sang
COPY --from=builder /build/target/*.jar app.jar

EXPOSE 8080

ENTRYPOINT ["java", "-jar", "app.jar"]